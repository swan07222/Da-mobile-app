// The tasks of a general project (the site's flow "tasks", /work?production=ID and /work/items/ID; website
// backend/src/modules/work/routes/tasks.js and app/pages/work.js, work-item.js): what the site says of them, and their steps.
// A shot project's workbench is workbench.ts.
import { ApiError, page, postForm, readJson, request } from '../api';
import { waitForForeground } from '../background';
import { reportFailure } from '../diagnostics';
import { FORM_TYPE } from '../form';
import { t, w } from '../i18n';
import { runJob } from '../jobs';
import { stepped } from '../live';
import { type Route, routeOf } from '../notify';
import { MAX_TRIES, sleep } from './retry';
import { type Pick, sendForTask } from './upload';

export type Terms = {
  take: string;
  rounds: number;
  workHours: number | null;
  fileTypes: string[];
  pay: string;
  rate: number | null;
};
export type Item = {
  id: string;
  code: string;
  title: string;
  status: 'todo' | 'doing' | 'submitted' | 'returned' | 'approved' | 'delivered' | 'accepted' | 'cancelled';
  round: number;
  priority: number;
  difficulty: number;
  worker: string;
  mine: boolean;
  due: string;
  late: boolean;
  /** Free, and its own date is over: who takes it gets the project's hours */
  passed: boolean;
  asked: string[];
  /** RMB fen; null: no price, or not for this person to see */
  pay: number | null;
};
/** What every page of a general project starts with */
type Head = {
  production: { id: string; title: string; status: string };
  may: { manage: boolean; review: boolean; deliver: boolean; work: boolean; staff: boolean } | null;
  seesPay: boolean;
  error: string;
  /** To be read and confirmed before the first task here */
  toRead?: { guide: boolean; titles: string[] } | null;
};
type Items = { items: Item[]; total: number; page: number; pages: number };
export type ItemsPage = Head &
  Items & {
    views: string[];
    view: string;
    /** Under one's own tasks: the ones free to take */
    free: Items | null;
    workHours: number | null;
    noPay: boolean;
  };
/** The project's terms, accepted before its tasks open (page work-agree, in the place of the list or of a task) */
export type AgreePage = Head & { terms: string };
export type ItemFile = {
  name: string;
  size: number;
  media?: { width?: number; height?: number; fps?: number; seconds?: number; note?: string } | null;
};
type Review = {
  round: number;
  ok: boolean;
  by: string;
  at: string;
  reasons: string[];
  note: string;
  /** Places commented on: a file by its number, a moment (s), a point; image: the name of its drawn picture */
  marks: { file: number; t: number | null; text: string; image?: string }[];
};
export type Version = {
  version: number;
  by: string;
  at: string;
  late: boolean;
  note: string;
  body: string;
  link: string;
  files: ItemFile[];
  warnings: string[];
  reviews: Review[];
};
/** The project's rules for a hand-in */
export type HandIn = {
  may: boolean;
  why: string;
  types: string[];
  maxMB: number | null;
  min: number;
  max: number;
  names: string[];
  nameHasCode: boolean;
  text: boolean;
  link: boolean;
  size: (number | null)[];
  fps: number | null;
  seconds: (number | null)[];
};
export type ItemPage = Head & {
  item: Item & {
    note: string;
    amount: number | null;
    after: string;
    helper: string;
    helperPct: number;
    fields: { name: string; value: string }[];
    files: ItemFile[];
    filesRemovedAt: string;
    askTime: { hours: number; why: string } | null;
  };
  batch: { id: string; name: string } | null;
  own: boolean;
  /** Returned as often as the project allows: an admin decides */
  stopped: boolean;
  settled: boolean;
  take: string;
  workHours: number | null;
  versions: Version[];
  history: { at: string; by: string; kind: string; note: string }[];
  /** Why it was last sent back, while it is still to be corrected; an older site leaves it out */
  back?: { from: 'review' | 'client' | 'reopened'; note: string } | null;
  handIn: HandIn | null;
  docs: { id: string; title: string; kind: string; version: number }[];
  guide: boolean;
  /** 'none': paid outside the site; 'missing': somebody has to set one */
  noPrice: '' | 'none' | 'missing';
  /** Had it before: when their time ended then */
  lateFrom: string;
  /** It waits for review and this person reviews: the page of the site where they do; else '' */
  reviewUrl?: string;
};

export const itemPath = (id: string) => `/work/items/${encodeURIComponent(id)}`;
export const itemsPath = (production: string, view: string, page = 1, free = 1) =>
  `/work?production=${encodeURIComponent(production)}&view=${view}${page > 1 ? `&page=${page}` : ''}${free > 1 ? `&free=${free}` : ''}`;

/** What the site said of a step, in its words */
const said = (ok: string) => (ok ? w(`work.said.${ok}`) : '');
/** A step of a task the site's own page has a form for: claim, release, time, talk */
export const itemStep = async (id: string, step: string, fields: Record<string, string> = {}) =>
  said((await postForm(`${itemPath(id)}/${step}`, fields)).ok);
export const agree = (production: string) => postForm('/work/agree', { production });

/** Why it came back and what to correct: what a reviewer or the client said, or why it was opened again. '' when it did not */
export function backOf({ item, versions, back }: ItemPage) {
  const last = versions[0]?.reviews.at(-1);
  return back !== undefined || item.status !== 'returned' || !last || last.ok
    ? back
    : { from: 'review' as const, note: [...last.reasons, last.note].filter(Boolean).join(' · ') };
}
/** That reason as it is said at the top of the task; '' when there is none */
export function whyBack(d: ItemPage) {
  const why = backOf(d);
  if (!why) return '';
  const who = why.from === 'review' ? w('page.work-item.toFix') : w(`work.back.${why.from}`);
  return `${who} ${why.note || w('page.work-item.seeMarks')}`;
}

/** Its number and title, as the lists and screens name a task */
export const itemName = (i: { code: string; title: string }) => [i.code, i.title].filter(Boolean).join(' · ');

/** How a project's tasks are taken, handed in, checked and paid (website areas/work/parts.tsx TermsList). pay: how an amount is written */
export const termLines = (of: Terms, pay: (fen: number) => string) =>
  [
    w(`work.terms.take.${of.take}`) + (of.workHours ? ` · ${w('work.terms.hours', { n: of.workHours })}` : ''),
    of.fileTypes.length > 0 && w('work.terms.files', { types: of.fileTypes.join(', ') }),
    w(`work.terms.rounds${of.rounds}`),
    w(`work.payBy.${of.pay}`) + (of.rate === null ? '' : ` · ${pay(of.rate)}`),
  ].filter(x => typeof x === 'string');

/** The rules for a hand-in in words (website pages/work-item.tsx ruleLines) */
export function ruleLines(r: HandIn) {
  const [min, max] = r.seconds;
  const range = min && max ? `${min}–${max}` : min ? `≥ ${min}` : `≤ ${max}`;
  return [
    r.min > 0 && w('page.work-item.rule.files', { min: r.min, max: r.max }),
    r.types.length > 0 && w('page.work-item.rule.types', { types: r.types.join(', ') }),
    r.maxMB && w('page.work-item.rule.size', { n: r.maxMB }),
    r.nameHasCode && w('page.work-item.rule.code'),
    r.names.length > 0 && w('page.work-item.rule.names', { names: r.names.join(', ') }),
    r.size[0] && w('page.work-item.rule.width', { n: r.size[0] }),
    r.size[1] && w('page.work-item.rule.height', { n: r.size[1] }),
    r.fps && w('page.work-item.rule.fps', { n: r.fps }),
    (min || max) && w('page.work-item.rule.seconds', { range }),
  ].filter(x => typeof x === 'string');
}

/** The hand-in's job (services/jobs.ts), and where what is written for it is kept */
export const handInJob = (id: string) => `item:${id}:up`;
export const handInDraft = (id: string, field: 'note' | 'body' | 'link') => `handin:${id}:${field}`;

type Answer = { ok?: boolean; status?: string; job?: string; error?: string; errors?: string[] };
const ASK_MS = 3000;
/** What the site's check says; a large file is checked in the background, and is then asked for until it is done */
async function answerOf(r: Response, signal: AbortSignal): Promise<{ status: number; body: Answer }> {
  let status = r.status;
  let body: Answer = (await readJson(r)) ?? {};
  let lost = 0;
  while (status === 202 && body.job) {
    await sleep(ASK_MS, signal);
    await waitForForeground(signal);
    if (signal.aborted) throw new ApiError(0, 'cancelled');
    try {
      const next = await request(`/work/jobs/${encodeURIComponent(body.job)}`, { signal });
      const read: Answer | undefined = await readJson(next);
      // the site restarting, or a broken answer: asked again
      if (next.status >= 500 && !read?.error) throw new ApiError(0, 'network');
      status = next.status;
      body = read ?? {};
      lost = 0;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 0) || signal.aborted || ++lost > MAX_TRIES) throw e;
    }
  }
  return { status, body };
}

/** Whether a version newer than this one is there: the hand-in arrived, although its answer did not */
async function arrivedAfter(id: string, version: number, signal: AbortSignal): Promise<Answer | null> {
  try {
    await sleep(ASK_MS, signal);
    const { item, versions } = (await page<ItemPage>(itemPath(id))).props;
    return (versions[0]?.version ?? 0) > version ? { ok: true, status: item.status } : null;
  } catch {
    return null;
  }
}

/**
 * Hands a task in: its files one after another, each going on from what already arrived, then the hand-in itself, and what
 * the site's checks found. It goes on when the screen is left. version: the last one handed in, 0 for none; sent: once it is
 * handed in (what was written can go)
 */
export function handIn(
  { id, name, version }: { id: string; name: string; version: number },
  picks: Pick[],
  text: { note: string; body: string; link: string },
  sent: () => void,
) {
  const to = { name: 'Item' as const, params: { id, title: name } };
  const total = picks.reduce((n, p) => n + p.size, 0) || 1;
  const about = {
    id: handInJob(id),
    upload: true,
    title: name,
    name: picks.map(p => p.name).join(', ') || w('page.work-item.handIn'),
    to,
    picks,
  };
  return runJob(about, {
    awake: picks.length > 0,
    async step(s) {
      const uploads: string[] = [];
      let before = 0;
      for (const pick of picks) {
        uploads.push(
          await sendForTask(id, pick, s.signal, p => {
            if (p.retryIn) s.retry(p.retryIn);
            else s.progress((before + p.received) / total);
          }),
        );
        before += pick.size;
      }
      s.checking();
      s.say({ kind: 'ok', text: w('page.work-item.sending') });
      const fields = [...uploads.map(x => ['uploads', x]), ...Object.entries(text)];
      const submit = async () => {
        const r = await request(`${itemPath(id)}/submit`, {
          method: 'POST',
          body: fields.map(pair => pair.map(encodeURIComponent).join('=')).join('&'),
          headers: { ...FORM_TYPE, Accept: 'application/json' },
          timeoutMs: 5 * 60e3,
          signal: s.signal,
        });
        return answerOf(r, s.signal);
      };
      const { status, body } = await submit().catch(async e => {
        const lost = e instanceof ApiError && e.status === 0 && !s.signal.aborted;
        const there = lost && (await arrivedAfter(id, version, s.signal));
        if (!there) throw e;
        return { status: 200, body: there };
      });
      if (body.ok) {
        sent();
        stepped();
        return { message: { kind: 'ok', text: said(body.status === 'approved' ? 'doneNow' : 'handedIn') } };
      }
      if (body.errors?.length)
        return { message: { kind: 'bad', text: [w('page.work-item.checksFound'), ...body.errors].join('\n• ') } };
      throw new ApiError(status, `http-${status}`, body.error);
    },
    failed(e, stopped) {
      if (stopped) return { message: { kind: 'warn', text: w('workbench.QuickUpload.cancelledResume') } };
      reportFailure('upload', e);
      const words = e instanceof ApiError && e.status && e.message !== e.code ? e.message : t.handInFailed;
      return { message: { kind: 'bad', text: words } };
    },
  });
}

/**
 * The next task of this person, or one free to take, which is theirs from now on: its screen. after: the one just done.
 * The site gives the most urgent one of all their projects: elsewhere says that it is not in this one.
 */
export async function nextTask(production: string, after = ''): Promise<{ to: Route; elsewhere: boolean }> {
  const r = await request('/work/next', {
    method: 'POST',
    body: `production=${encodeURIComponent(production)}&after=${encodeURIComponent(after)}`,
    headers: FORM_TYPE,
  });
  const path = (r.url || '').replace(/^https?:\/\/[^/]+/, '');
  const err = /[?&]err=([^&#]*)/.exec(path);
  if (err) throw new ApiError(400, 'refused', decodeURIComponent(err[1].replace(/\+/g, ' ')));
  const to = routeOf(path);
  if (!r.ok || !to) throw new ApiError(r.status, 'error');
  if (to.name !== 'Item') return { to, elsewhere: true };
  // Whose it is only its page says; without that answer it is opened as before
  const at = await page<Head>(itemPath(to.params.id)).then(
    x => x.props.production?.id,
    () => undefined,
  );
  return {
    to: { ...to, params: { ...to.params, said: said(/[?&]ok=([\w-]+)/.exec(path)?.[1] ?? '') } },
    elsewhere: !!at && at !== production,
  };
}
