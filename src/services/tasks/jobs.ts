// A shot's files on their way, as jobs that go on when the shot is left (services/jobs.ts): the finished ZIP to the site and
// its check, the shot's ZIP to the phone, and its other files. The ZIP being sent is kept on the phone until the site has
// checked it (transfers.ts), so an upload that was cut off goes on where it was.
import type { File } from 'expo-file-system';
import { ApiError, checkSession, errorText, readJson, request, serverFailed, sessionId } from '../api';
import { waitForForeground } from '../background';
import { reportFailure } from '../diagnostics';
import { failureText } from '../failure';
import { fetchFile } from '../fetchFile';
import { discardUpload, type ExpectedFile, localFile, matches } from '../files';
import { fmtBytes } from '../format';
import { t, w } from '../i18n';
import { forgetJob, jobs, type Message, type Outcome, runJob, type Step } from '../jobs';
import { downloadZip } from './download';
import { shotPath } from './paths';
import { diskFull } from './retry';
import { discard, lookup, prepare, record, restore, startDownload, type TaskRef, type Transfer } from './transfers';
import { type Pick, pollReceipt, uploadResult } from './upload';
import { findRow, type RowData } from './workbench';

export { shotPath };
/** The names of a shot's jobs begin with this: then up (its result), zip (its ZIP), or the address of another file */
export const shotJobs = (org: string, id: string) => `shot:${org}/${id}:`;
const about = ({ org, id, tab, title }: TaskRef, what: string, upload: boolean, name: string) => ({
  id: shotJobs(org, id) + what,
  upload,
  title,
  name,
  to: { name: 'Task' as const, params: { org, id, tab, title } },
});

/** What was said of the shot's files earlier: gone once it is not so any more. which: the part of a job's name after shotJobs */
function forgetSaid({ org, id }: { org: string; id: string }, stale: (which: string, message: Message) => boolean) {
  const start = shotJobs(org, id);
  for (const { id: name, state, message, file } of jobs())
    if (state === 'over' && message && !file && name.startsWith(start) && stale(name.slice(start.length), message))
      forgetJob(name);
}
/** Another download begins: that an earlier one failed is no news any more */
const forgetFailed = (task: TaskRef) => forgetSaid(task, (which, m) => which !== 'up' && m.kind !== 'ok');
/**
 * The shot as the site shows it now. "Passed the checks" of an upload that was withdrawn or sent back, and a failed download
 * of a ZIP that is not needed any more, are forgotten; so is a download that was cut off when the shot is not theirs to work on
 */
export function forgetOutdated(org: string, r: RowData) {
  const working = r.state === 'todo' || r.state === 'fix';
  const task = { org, id: r.id };
  const cut = lookup(task, 'download');
  const zip = `${shotJobs(org, r.id)}zip`;
  if (cut && !(working && r.claim === 'mine') && !jobs().some(j => j.id === zip && j.state !== 'over')) discard(cut);
  forgetSaid(task, (which, m) =>
    which === 'up'
      ? // (one the site is still checking has its entry in the journal)
        m.kind === 'ok' && working && !lookup(task, 'upload')
      : !working && ['zip', 'repair-download'].includes(which),
  );
}

export const resuming = (done: number, total: number) =>
  w('workbench.QuickUpload.resuming', { done: fmtBytes(done), total: fmtBytes(total) });

/** Why an upload stopped, and that it can go on. pct: how far it came */
function uploadFailure(e: unknown, pct: number) {
  if (!(e instanceof ApiError)) return t.network;
  if (e.message && e.message !== e.code) return e.message;
  if (e.status === 401) return w('workbench.QuickUpload.signInAgain');
  if (e.status) return w('workbench.QuickUpload.uploadFailedHttp', { status: e.status });
  return w('workbench.QuickUpload.connectionLostResume', { pct });
}

/** Waits for the site's check of what was sent, and tidies the journal by what it found */
async function receipt(s: Step, entry: Transfer, initial?: Awaited<ReturnType<typeof uploadResult>>): Promise<Outcome> {
  const session = sessionId();
  const received: Message = { kind: 'ok', text: w('workbench.QuickUpload.receivedChecking') };
  s.checking();
  s.say(received);
  await waitForForeground(s.signal);
  const result = await pollReceipt(entry.org, entry.id, entry.checking || '', s.signal, initial).catch((e: unknown) => {
    checkSession(session);
    // The site no longer knows of this upload: asking again would never be answered, so the ZIP kept here can be sent again
    if (e instanceof ApiError && e.status === 404) record({ ...entry, checking: undefined });
    throw e;
  });
  checkSession(session);
  if (result.state === 'queued' || result.state === 'checking') return { message: received };
  if (result.state === 'receiving') {
    record({ ...entry, checking: undefined });
    return { message: { kind: 'warn', text: w('workbench.QuickUpload.cancelledResume') } };
  }
  if (!['done', 'failed', 'refused'].includes(result.state)) throw new Error('Unknown upload state');
  // The check itself broke off: the site still has the file, and sending the same one again starts the check again
  if (result.state === 'failed' && result.received?.pack) {
    record({ ...entry, checking: undefined });
    return { message: { kind: 'bad', text: result.text || t.error } };
  }
  discard(entry);
  const passed = result.state === 'done' && result.ok;
  return {
    message: {
      kind: passed ? 'ok' : 'bad',
      // (the shot's own ZIP and the finished one have the same name: the size tells which was sent)
      text: passed
        ? w('workbench.QuickUpload.uploadPassedPlain')
        : `${t.zipRefused}\n${entry.name} · ${fmtBytes(entry.size)}`,
      detail: result.text,
    },
  };
}
/** The check could not be asked for: it is there to be asked again */
function receiptFailure(e: unknown, stopped: boolean, session: number): Outcome {
  if (stopped) return { message: null };
  reportFailure('receipt', e, session);
  return { message: { kind: 'warn', text: failureText(e) } };
}

/** Sends the picked ZIP as the shot's result, resumable, and tells what the site's check says */
export function sendZip(task: TaskRef, pick: Pick) {
  const session = sessionId();
  let phase: 'staging' | 'sending' | 'checking' = 'staging';
  let part = 0;
  const job = { ...about(task, 'up', true, pick.name), picks: [pick] };
  return runJob(job, {
    awake: true,
    resumes: true,
    async step(s) {
      const entry = await prepare(task, pick);
      const copy = restore(entry);
      if (!copy) throw new Error('Missing copy');
      discardUpload(pick.uri);
      phase = 'sending';
      const end = await uploadResult(
        task.org,
        task.id,
        copy,
        s.signal,
        p => {
          part = p.total ? p.received / p.total : 0;
          if (p.received !== entry.received) {
            entry.received = p.received;
            record(entry);
          }
          if (p.resumedFrom) s.say({ kind: 'ok', text: resuming(p.resumedFrom, p.total) });
          if (p.retryIn) s.retry(p.retryIn);
          else s.progress(part);
        },
        // Written down before /finish, so a lost reply cannot cause a second submission
        uploadId => record({ ...entry, checking: uploadId }),
      );
      phase = 'checking';
      return receipt(s, { ...entry, checking: end.id }, end);
    },
    failed(e, stopped) {
      if (phase === 'checking') return receiptFailure(e, stopped, session);
      if (stopped) return { message: { kind: 'warn', text: w('workbench.QuickUpload.cancelledResume') } };
      reportFailure('upload', e, session);
      const text = phase === 'staging' ? t.storageError : uploadFailure(e, Math.floor(part * 100));
      return { message: { kind: 'bad', text } };
    },
  });
}

/** Asks what the site's check says about a ZIP sent earlier */
export function checkZip(entry: Transfer) {
  const session = sessionId();
  return runJob(about(entry, 'up', true, entry.name), {
    awake: false,
    step: s => receipt(s, entry),
    failed: (e, stopped) => receiptFailure(e, stopped, session),
  });
}

/** Where the shot's ZIP is kept: another place for every state and version, so an old one is never taken for the new one */
export const zipOf = (org: string, r: RowData): File =>
  localFile(
    ['tasks', org, r.id, r.state, String(r.sub?.version || ''), r.sub?.sha || ''],
    r.zip || `${r.pkg}.zip`,
    true,
  );

/**
 * May this person have the shot's ZIP now? The download takes a shot that nobody has, so what would stop that is said before
 * anything is fetched, with the project whose guide is still to be read.
 */
export async function askForZip(
  org: string,
  id: string,
  signal?: AbortSignal,
): Promise<{ refused: Message } | { refused?: undefined; expected: ExpectedFile; stored: boolean }> {
  const r = await request(`${shotPath(org, id)}/can-download.json`, { signal });
  const b = (await readJson(r)) ?? {};
  if (!r.ok || b.ok !== true) {
    const said = typeof b.error === 'string' ? b.error : '';
    // the site's own failure says nothing about this shot
    if (r.status >= 500 && !said) throw new ApiError(r.status, `http-${r.status}`);
    const text = said || w('page.org-work.downloadNotPossible');
    const guide = typeof b.guide === 'string' && b.guide ? b.guide : undefined;
    return { refused: { kind: 'bad', text, guide } };
  }
  const expected: ExpectedFile = {};
  if (b.exact) expected.size = b.size;
  if (b.sha256) expected.sha256 = b.sha256;
  return { expected, stored: b.exact === true };
}

function downloadFailure(e: unknown, session: number): Outcome {
  reportFailure('download', e, session);
  const other = serverFailed(e) ? t.serverError : w('page.org-work.downloadFailedTryAgain');
  const text = diskFull(e) ? t.storageError : errorText(e, t.network, other);
  return { message: { kind: 'bad', text } };
}

/** The shot's ZIP to the phone, where it stays; the one already there when it is still the right one and again is not asked */
export function fetchZip(task: TaskRef, r: RowData, again: boolean) {
  const session = sessionId();
  forgetFailed(task);
  let begun = false;
  return runJob(about(task, 'zip', false, zipOf(task.org, r).name), {
    awake: true,
    resumes: true,
    step: s =>
      zipStep(s, task, r, again, () => {
        begun = true;
      }),
    failed(e, stopped) {
      if (stopped) return { message: begun ? { kind: 'warn', text: t.pendingZip } : null };
      return downloadFailure(e, session);
    },
  });
}

/**
 * Goes on with a download that was cut off, from the profile. The shot may have changed meanwhile: one that is not this
 * person's any more is not taken again by it (the download of a free shot takes it), and there is nothing left to go on with.
 */
export function continueZip(entry: Transfer) {
  const session = sessionId();
  const { org, id, tab, title, name } = entry;
  const task = { org, id, tab, title };
  forgetFailed(task);
  return runJob(about(task, 'zip', false, name), {
    awake: true,
    resumes: true,
    async step(s) {
      const found = await findRow(org, id, tab);
      checkSession(session);
      if (s.signal.aborted) throw new Error('Cancelled');
      const r = found?.row;
      if (r?.claim !== 'mine' || (r.state !== 'todo' && r.state !== 'fix')) {
        discard(entry);
        return { message: { kind: 'warn', text: t.zipNotNeeded } };
      }
      return zipStep(s, task, r, false);
    },
    failed: (e, stopped) => (stopped ? { message: { kind: 'warn', text: t.pendingZip } } : downloadFailure(e, session)),
  });
}

async function zipStep(s: Step, task: TaskRef, r: RowData, again: boolean, begun?: () => void): Promise<Outcome> {
  const session = sessionId();
  const target = zipOf(task.org, r);
  const may = await askForZip(task.org, task.id, s.signal);
  checkSession(session);
  if (may.refused) return { message: may.refused };
  const whole = !again && r.claim === 'mine' && target.exists && (await matches(target, may.expected));
  if (whole) {
    // (closed after the file had arrived, before that was written down)
    const old = lookup(task, 'download');
    if (old) discard(old);
    return { message: null, file: target };
  }
  const entry = startDownload(task, target.name);
  begun?.();
  const file = await downloadZip(`${shotPath(task.org, task.id)}/download`, target, {
    signal: s.signal,
    expected: may.expected,
    stored: may.stored,
    onProgress: s.progress,
    onRetry: s.retry,
  });
  checkSession(session);
  discard(entry);
  return { message: null, file };
}

/** Another file of the shot: its result, the comparison, the rejected upload. Not kept. size: what is known of it */
export function fetchShotFile(task: TaskRef, path: string, name: string, size?: number) {
  const session = sessionId();
  const folder = ['tasks', task.org, task.id, path];
  forgetFailed(task);
  return fetchFile(about(task, path, false, name), `${shotPath(task.org, task.id)}/${path}`, folder, size, e =>
    downloadFailure(e, session),
  );
}
