import { z } from 'zod';
import { ApiError, api, page, request } from '../api';
import { keepAnswer, keptAnswer } from '../cache';
import type { WorkTab } from '../notify';

export type NotePart = { text: string; sec?: number; t?: number };
type Mark = { id: string; t: number; note: string };
export type RowData = {
  id: string;
  code: string;
  name: string;
  file: string;
  size: number;
  project: string;
  projectId: string;
  folder: string;
  productionId: string;
  production: string;
  clientId: string;
  client: string;
  state: WorkTab;
  final?: boolean;
  phase: string;
  test: boolean;
  sample?: boolean;
  trialOf?: string;
  repair: boolean;
  next: { kind: string; text: string; movesAt?: number | null } | null;
  claim: 'none' | 'mine' | 'other';
  claimName: string;
  claimAt: string;
  takenAt: number;
  takenBy: string;
  video: boolean;
  thumb: boolean;
  durationSec: number;
  payMinor: number | null;
  halfPay: boolean;
  /** pct: the review fee, in percent, as the admins set it (loadWork) */
  fees?: { count: number; base: number; fee: number; pay: number; pct?: number } | null;
  halfReasons?: {
    kind: 'late' | 'returned' | 'notAttempt';
    at: number | null;
    n: number;
    by: string;
    /** late: they had the shot before, and its full-pay time was over when they took it again (at is then only that moment) */
    retaken?: boolean;
  }[];
  fullPayHours?: number | null;
  refused?: { at: string; text: string } | null;
  clockWaits?: number | null;
  /** Give up: '' not mine to give up, 'group' or 'repair' where the shot goes; and what it costs, in RMB fen */
  giveUp?: '' | 'group' | 'repair';
  giveUpFeeMinor?: number;
  timeMs: number;
  day: string;
  dayLabel: string;
  dueMs: number;
  pkg: string;
  zip: string;
  late: boolean;
  claimDue: { halfPayAt: number; releaseAt: number | null } | null;
  fixDue?: number | null;
  sub: {
    name: string;
    at: string;
    by: string;
    sha: string;
    version: string;
    size: number;
    team: boolean;
    comparison: boolean;
    mine: boolean;
    own?: boolean;
  } | null;
  review: {
    team: boolean;
    by: string;
    at: string;
    reasons: string;
    note: NotePart[];
    marks: Mark[];
    upheld: { at: string; note: NotePart[] } | null;
  } | null;
  canAppeal: boolean;
  canFinalAbandon: boolean;
  compare: string;
  rejected: string;
  withdraw?: 'ok' | 'locked' | '';
  withdrawId?: string;
};
export type Mine = {
  open: number;
  max: number;
  fixes: number;
  releaseAt: number | null;
  halfPayAt: number | null;
  fixAt: number | null;
};
type WorkTabItem = { key: WorkTab; href: string; label: string; n: number };
export type WorkPage = {
  org: { id: string; name: string };
  tab: WorkTab;
  tabs: WorkTabItem[];
  summary: { approved: number; total: number; review: number; totalSec: number; nextDue: string; hasTest: boolean };
  rows: RowData[];
  paged: { page: number; pages: number; total: number };
  q?: string;
  member: boolean;
  manyMembers: boolean;
  mine: Mine | null;
  message: string;
  errorMsg: string;
  uploaded: { code: string; team: boolean } | null;
  qUnread: number;
};

export const TAB_ORDER: WorkTab[] = ['todo', 'fix', 'review', 'approved', 'final'];
const tabPath = (org: string, tab: WorkTab) => `/${encodeURIComponent(org)}/work${tab === 'todo' ? '' : `/${tab}`}`;
/** One tab of the workbench page, as data (extra: ?page= / ?q= / ?find=) */
export async function loadWork(org: string, tab: WorkTab, extra = ''): Promise<WorkPage> {
  const { props, shared } = await page<WorkPage>(tabPath(org, tab) + extra);
  const pct = (shared as { site?: { feePct?: number } } | undefined)?.site?.feePct;
  return { ...props, rows: props.rows.map(r => (r.fees ? { ...r, fees: { ...r.fees, pct } } : r)) };
}

const keptName = (org: string, tab: WorkTab) => `work-${org}-${tab}`;
/** Keeps a tab's first page for the next opening and for the time without a connection; what was said once is not said again */
export const keepWork = (org: string, tab: WorkTab, d: WorkPage) =>
  keepAnswer(keptName(org, tab), { ...d, message: '', errorMsg: '', uploaded: null });
export const keptWork = (org: string, tab: WorkTab) => keptAnswer<WorkPage>(keptName(org, tab));
/** A shot as the lists kept on the phone show it: first the one of the tab it was opened from */
export async function keptRow(org: string, id: string, tab: WorkTab): Promise<{ row: RowData; tab: WorkTab } | null> {
  for (const which of [tab, ...TAB_ORDER.filter(x => x !== tab)]) {
    const row = (await keptWork(org, which))?.rows.find(r => r.id === id);
    if (row) return { row, tab: which };
  }
  return null;
}

/** The work group and tab that list the shot now, as the site's own link for it (/work/shot/ID) finds them; null: not a workbench */
export async function locateTask(id: string): Promise<{ org: string; tab: WorkTab } | null> {
  const r = await request(`/work/shot/${encodeURIComponent(id)}`, { headers: { 'X-M3D-Page': '1' } });
  const m = /^https?:\/\/[^/]+\/([A-Za-z0-9_-]+)\/work(?:\/(fix|review|approved|final))?(?:[?#]|$)/.exec(r.url || '');
  if (m) return { org: m[1], tab: (m[2] as WorkTab | undefined) ?? 'todo' };
  if (!r.ok) throw new ApiError(r.status, 'error');
  return null;
}

/** The shot's row as the workbench shows it now: in the tab it was in, else in another (it may have moved on) */
export async function findRow(org: string, id: string, tab: WorkTab): Promise<{ row: RowData; tab: WorkTab } | null> {
  for (const which of [tab, ...TAB_ORDER.filter(x => x !== tab)]) {
    try {
      const d = await loadWork(org, which, `?find=${encodeURIComponent(id)}`);
      const row = d.rows.find(r => r.id === id);
      if (row) return { row, tab: which };
    } catch (e) {
      if (which === tab) throw e;
    }
  }
  return null;
}

const time = z.number().nullable();
const clocksResponse = z.object({
  mine: z
    .object({
      open: z.number(),
      max: z.number(),
      fixes: z.number(),
      halfPayAt: time,
      releaseAt: time,
      fixAt: time,
    })
    .nullable(),
});
export async function deadline(org: string) {
  try {
    return clocksResponse.parse(await api('/' + encodeURIComponent(org) + '/work/api/v1/deadlines')).mine;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return (await loadWork(org, 'todo')).mine;
    throw error;
  }
}
