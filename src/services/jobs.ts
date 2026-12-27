// What is being sent or fetched, wherever the person goes in the app. A screen starts a job here and reads how it stands
// (ui/hooks/useJobs.ts); leaving the screen does not end it, and the bar over the tabs shows it (ui/screens/home/JobsBar.tsx).
// What is over stays in the list until it was seen. Jobs belong to one sign-in: signing out ends them.
import type { File } from 'expo-file-system';
import { beginTransfer, type Lease, stopTransfers } from './background';
import { discardUpload } from './files';
import type { Route } from './notify';
import type { Pick } from './tasks/upload';

/** Something said about a job or a shot. guide: the project whose guide the site wants read first */
export type Message = { kind: 'ok' | 'bad' | 'warn'; text: string; detail?: string; guide?: string };
/** How a job ended: what to say, and the file that was fetched. Neither: nothing to say */
export type Outcome = { message: Message | null; file?: File };
type About = {
  /** One job at a time has this name: shot:<group>/<id>:up, brief:<id>:docs-0 … */
  id: string;
  upload: boolean;
  /** The shot, brief or chat it is about, and the file */
  title: string;
  name: string;
  /** The screen that shows it */
  to: Route | null;
  /** The picker's copies that are sent. They are the job's own: gone when it leaves the list, unless they are sent once more */
  picks?: Pick[];
};
export type Job = About &
  Outcome & {
    /** running: bytes are on their way; checking: the site looks at what was sent */
    state: 'running' | 'checking' | 'over';
    pct: number;
    /** The connection was lost: tried again in so many seconds */
    retryIn?: number;
  };
export type Step = {
  signal: AbortSignal;
  /** 0..1 */
  progress: (part: number) => void;
  retry: (seconds: number) => void;
  say: (message: Message | null) => void;
  /** Everything is sent: from here on the app only asks what the site found */
  checking: () => void;
};

let list: Job[] = [];
const listeners = new Set<() => void>();
const running = new Map<string, AbortController>();

function set(next: Job[]) {
  list = next;
  for (const heard of [...listeners]) heard();
}
/** The same array until something changes */
export const jobs = () => list;
export function onJobs(heard: () => void) {
  listeners.add(heard);
  return () => {
    listeners.delete(heard);
  };
}
export const isRunning = (id: string) => running.has(id);
const SMALL = 20 * 1024 * 1024;
/** A small file arrives before Android would end an app in the background: no notice for it. size: undefined, not known */
export const needsNotice = (size?: number) => size === undefined || size > SMALL;

/** The list without this job; its picked files go, unless the next one sends the same */
function without(id: string, next: Pick[] = []) {
  for (const { uri } of list.find(j => j.id === id)?.picks ?? [])
    if (!next.some(x => x.uri === uri)) discardUpload(uri);
  return list.filter(j => j.id !== id);
}
/** Takes a job that is over out of the list: it was seen, or its file was handed over */
export function forgetJob(id: string) {
  if (!running.has(id) && list.some(j => j.id === id)) set(without(id));
}
export const stopJob = (id: string) => running.get(id)?.abort();
/** Signing out: what runs stops, and its end is told to nobody */
export function stopJobs() {
  const stopping = [...running.values()];
  running.clear();
  for (const ctrl of stopping) ctrl.abort();
  stopTransfers();
  if (list.length) set([]);
}

/**
 * Runs one job. false: one with this name is already on its way.
 * awake: Android may not end it in the background; resumes: cut off all the same, it is offered again in the profile.
 * failed: what to say of an error (null: nothing).
 */
export async function runJob(
  about: About,
  {
    awake,
    resumes = false,
    step,
    failed,
  }: {
    awake: boolean;
    resumes?: boolean;
    step: (s: Step) => Promise<Outcome>;
    failed: (error: unknown, stopped: boolean) => Outcome;
  },
): Promise<boolean> {
  const { id } = about;
  if (running.has(id)) return false;
  const ctrl = new AbortController();
  running.set(id, ctrl);
  set([...without(id, about.picks), { ...about, state: 'running', pct: 0, message: null }]);
  // Signed out, or signed in as someone else, meanwhile: this job says nothing any more
  const mine = () => running.get(id) === ctrl;
  const put = (part: Partial<Job>) => {
    if (mine()) set(list.map(j => (j.id === id ? { ...j, ...part } : j)));
  };
  let lease: Lease | undefined;
  let pct = 0;
  let waiting = false;
  let outcome: Outcome;
  let unfinished = false;
  try {
    // A phone that refuses the service still transfers while the app is open
    if (awake) lease = await beginTransfer(ctrl, about.upload, resumes).catch(() => undefined);
    if (ctrl.signal.aborted) throw new Error('Cancelled');
    outcome = await step({
      signal: ctrl.signal,
      progress(part) {
        const now = Math.max(0, Math.min(100, Math.floor(part * 100)));
        if (now === pct && !waiting) return;
        pct = now;
        waiting = false;
        lease?.progress(pct);
        put({ pct, retryIn: undefined });
      },
      retry(seconds) {
        waiting = true;
        put({ retryIn: seconds });
      },
      say: message => put({ message }),
      checking() {
        lease?.finish();
        put({ state: 'checking', pct: 100, retryIn: undefined });
      },
    });
  } catch (e) {
    unfinished = true;
    outcome = failed(e, ctrl.signal.aborted);
  } finally {
    lease?.finish(unfinished);
  }
  if (!mine()) return true;
  running.delete(id);
  if (outcome.message || outcome.file)
    set(list.map(j => (j.id === id ? { ...j, retryIn: undefined, ...outcome, state: 'over' } : j)));
  else forgetJob(id);
  return true;
}
