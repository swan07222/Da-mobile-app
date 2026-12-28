// Offline work: one takes shots, downloads them as one ZIP, works on a computer and hands the finished packs in together
// (website pages/org-offline.tsx). The app shows the shots and how they stand; the batches themselves are the site's page.
import { fmtDur } from '../format';
import { fill, lang, t, w } from '../i18n';
import { fmtTimeBj, leftText } from './words';

export type OfflineTab = 'todo' | 'fix' | 'review' | 'approved';
export type OfflineRow = {
  id: string;
  code: string;
  file: string;
  project: string;
  state: OfflineTab;
  claim: 'mine' | 'other' | 'none';
  claimName: string;
  durationSec: number;
  /** When full pay ends and when it goes back to the group; 0: no such limit */
  halfPayAt: number;
  releaseAt: number;
  /** It waits for its download: the clock has not started */
  clockWaits: boolean;
  review: { reasons: string[]; note: string } | null;
};
export type OfflinePage = {
  org: { id: string; name: string };
  counts: Record<OfflineTab, number>;
  rows: OfflineRow[];
  /** The reject reasons by key, Chinese and English */
  reasons?: Record<string, [zh: string, en: string]>;
};
export const OFFLINE_TABS: OfflineTab[] = ['fix', 'todo', 'review', 'approved'];

export const offlinePath = (org: string) => `/${encodeURIComponent(org)}/offline`;
/** The site's page at one tab, with one shot searched for */
export const offlineShotPath = (org: string, r: Pick<OfflineRow, 'state' | 'code'>) =>
  `${offlinePath(org)}?tab=${r.state}&text=${encodeURIComponent(r.code)}`;

/** One's own shots first: they are the ones whose clock runs */
export const offlineRows = (d: OfflinePage, tab: OfflineTab) => {
  const rank = { mine: 0, none: 1, other: 2 };
  return d.rows.filter(r => r.state === tab).sort((a, b) => rank[a.claim] - rank[b.claim]);
};
/** project · length · who has it */
export const offlineFacts = (r: OfflineRow) =>
  [
    r.project,
    r.durationSec > 0 && fmtDur(r.durationSec),
    r.claim === 'mine' ? w('workbench.Row.youAreResponsible') : r.claimName || (r.claim === 'none' && t.offlineFree),
  ]
    .filter(Boolean)
    .join(' · ');
/** Why it was sent back */
export function offlineWhy(r: OfflineRow, reasons: OfflinePage['reasons']) {
  if (r.state !== 'fix' || !r.review) return '';
  const named = r.review.reasons.map(k => reasons?.[k]?.[lang === 'zh' ? 0 : 1] ?? k);
  return [named.join(' · '), r.review.note].filter(Boolean).join('\n') || w('workbench.Row.noReasonGivenContactThe');
}
/** The clock of one's own shot: full pay first, then when it goes back to the group */
export function offlineClock(r: OfflineRow, now: number) {
  if (r.claim !== 'mine' || r.clockWaits || (r.state !== 'todo' && r.state !== 'fix')) return '';
  const until = (at: number) => ({ time: fmtTimeBj(at), left: leftText(at - now) });
  if (r.halfPayAt > now) return w('workbench.Row.fullPayUntil', until(r.halfPayAt));
  if (r.releaseAt > now)
    return r.halfPayAt
      ? w('workbench.Row.fullPayEndedReleaseAt', until(r.releaseAt))
      : w('workbench.Row.releasedAt', until(r.releaseAt));
  return '';
}
export const seeAll = (n: number) => fill(t.offlineAll, { n });
