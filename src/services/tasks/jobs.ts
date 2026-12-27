// A shot's files on their way, as jobs that go on when the shot is left (services/jobs.ts): the finished ZIP to the site and
// its check, the shot's ZIP to the phone, and its other files. The ZIP being sent is kept on the phone until the site has
// checked it (transfers.ts), so an upload that was cut off goes on where it was.
import type { File } from 'expo-file-system';
import { ApiError, checkSession, errorText, readJson, request, sessionId } from '../api';
import { waitForForeground } from '../background';
import { reportFailure } from '../diagnostics';
import { fetchFile } from '../fetchFile';
import { discardUpload, type ExpectedFile, localFile, matches } from '../files';
import { fmtBytes } from '../format';
import { t, w } from '../i18n';
import { type Message, type Outcome, runJob, type Step } from '../jobs';
import { downloadZip } from './download';
import { discard, prepare, record, restore, startDownload, type TaskRef, type Transfer } from './transfers';
import { type Pick, pollReceipt, uploadResult } from './upload';
import type { RowData } from './workbench';

export const shotPath = (org: string, id: string) => `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(id)}`;
/** The names of a shot's jobs begin with this: then up (its result), zip (its ZIP), or the address of another file */
export const shotJobs = (org: string, id: string) => `shot:${org}/${id}:`;
const about = ({ org, id, tab, title }: TaskRef, what: string, upload: boolean, name: string) => ({
  id: shotJobs(org, id) + what,
  upload,
  title,
  name,
  to: { name: 'Task' as const, params: { org, id, tab, title } },
});

export const resuming = (done: number, total: number) =>
  w('workbench.QuickUpload.resuming', { done: fmtBytes(done), total: fmtBytes(total) });

/** Why an upload stopped, and that it can go on. pct: how far it came */
function uploadFailure(e: unknown, pct: number) {
  if (!(e instanceof ApiError)) return w('workbench.QuickUpload.theConnectionDroppedTryAgain');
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
  const result = await pollReceipt(entry.org, entry.id, entry.checking || '', s.signal, initial);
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
      text: passed ? w('workbench.QuickUpload.uploadPassedPlain') : t.zipRefused,
      detail: result.text,
    },
  };
}
/** The check could not be asked for: it is there to be asked again */
function receiptFailure(e: unknown, stopped: boolean, session: number): Outcome {
  if (stopped) return { message: null };
  reportFailure('receipt', e, session);
  return { message: { kind: 'warn', text: errorText(e, t.network, t.error) } };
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
    const text = typeof b.error === 'string' ? b.error : w('page.org-work.downloadNotPossible');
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
  const full = e instanceof Error && /ENOSPC|no space left/i.test(e.message);
  const text = full ? t.storageError : errorText(e, t.network, w('page.org-work.downloadFailedTryAgain'));
  return { message: { kind: 'bad', text } };
}

/** The shot's ZIP to the phone, where it stays; the one already there when it is still the right one and again is not asked */
export function fetchZip(task: TaskRef, r: RowData, again: boolean) {
  const session = sessionId();
  const target = zipOf(task.org, r);
  let begun = false;
  return runJob(about(task, 'zip', false, target.name), {
    awake: true,
    resumes: true,
    async step(s) {
      const may = await askForZip(task.org, task.id, s.signal);
      checkSession(session);
      if (may.refused) return { message: may.refused };
      if (!again && r.claim === 'mine' && target.exists && (await matches(target, may.expected)))
        return { message: null, file: target };
      const entry = startDownload(task, target.name);
      begun = true;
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
    },
    failed(e, stopped) {
      if (stopped) return { message: begun ? { kind: 'warn', text: t.pendingZip } : null };
      return downloadFailure(e, session);
    },
  });
}

/** Another file of the shot: its result, the comparison, the rejected upload. Not kept. size: what is known of it */
export function fetchShotFile(task: TaskRef, path: string, name: string, size?: number) {
  const session = sessionId();
  const folder = ['tasks', task.org, task.id, path];
  return fetchFile(about(task, path, false, name), `${shotPath(task.org, task.id)}/${path}`, folder, size, e =>
    downloadFailure(e, session),
  );
}
