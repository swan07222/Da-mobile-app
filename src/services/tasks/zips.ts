// The task ZIPs on this phone (jobs.ts zipOf). They are kept so that a shot's files are there without a connection, and removed
// once nobody needs them: the shot is approved, it left the group, or a month has passed. A shot that is opened tidies its own
// (ui/screens/tasks/useShot.ts); this is for those that are not opened again.
import { api, checkSession, sessionId } from '../api';
import { keptFolders, pruneKept } from '../files';
import { jobs } from '../jobs';
import { shotJobs } from './jobs';

const ROOT = 'tasks';
const MONTH_MS = 30 * 24 * 3600_000;
const EVERY_MS = 6 * 3600_000;
let last = { session: -1, at: 0 };

/** Not while one of its files is on its way */
function drop(org: string, id: string) {
  if (jobs().some(j => j.state !== 'over' && j.id.startsWith(shotJobs(org, id)))) return;
  try {
    pruneKept([ROOT, org, id], null);
  } catch {
    /* open elsewhere: next time */
  }
}
/** The room they take, in bytes */
export function zipSpace() {
  try {
    return keptFolders([ROOT]).reduce((n, x) => n + x.size, 0);
  } catch {
    return 0;
  }
}
export function removeZips() {
  for (const { name: org } of keptFolders([ROOT])) for (const { name: id } of keptFolders([ROOT, org])) drop(org, id);
}

/** Now and then: the site is asked only about groups with ZIPs here, and without its answer only the old ones go */
export async function tidyZips(now = Date.now()) {
  const session = sessionId();
  if (last.session === session && now - last.at < EVERY_MS) return;
  last = { session, at: now };
  try {
    for (const { name: org } of keptFolders([ROOT])) {
      const kept = keptFolders([ROOT, org]);
      if (!kept.length) continue;
      const states = await statesOf(org).catch(() => null);
      checkSession(session);
      for (const { name: id, newest } of kept) {
        const state = states?.get(id);
        const done = !!states && (!state || state === 'approved' || state === 'final');
        if (done || now - newest > MONTH_MS) drop(org, id);
      }
    }
  } catch {
    /* signed out, or storage unavailable */
  }
}
/** The tab each shot of the group is in now (the site's /work/live.json) */
async function statesOf(org: string) {
  const { taskIds, states } = await api<{ taskIds: string[]; states: Record<string, string> }>(
    `/${encodeURIComponent(org)}/work/live.json`,
  );
  return new Map(taskIds.map(id => [id, states[id] || 'todo']));
}
