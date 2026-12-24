// What the workbench says about a shot (website areas/workbench/Row.tsx): its tab, who has it, the time left, the pay and
// why it is halved, and the words of the confirms.
import { fmtClock, fmtCnyMinor, fmtTime } from '../format';
import { w } from '../i18n';
import type { NotePart, RowData } from './workbench';

/** The tab names the site's workbench uses */
export const tabName = (k: string) =>
  (
    ({
      todo: w('common.toDo'),
      fix: w('common.needsFix'),
      review: w('common.inReview'),
      approved: w('common.approved2'),
      final: w('common.clientApproved'),
    }) as Record<string, string>
  )[k] || k;

export const memberOf = (r: RowData) => r.claimName || w('workbench.Row.notTakenYet');
export const isOverdue = (r: RowData, now: number) =>
  r.claim === 'mine' && r.state === 'todo' && !r.test && r.claimDue != null && now >= r.claimDue.halfPayAt;

/** "2 h 5 min"; never below one minute */
export function leftText(ms: number) {
  const min = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(min / 60);
  if (!h) return w('workbench.Row.leftM', { m: min });
  return min % 60 ? w('workbench.Row.leftHm', { h, m: min % 60 }) : w('workbench.Row.leftH', { h });
}
export function relTime(ms: number, now: number) {
  const s = Math.max(0, now - ms) / 1000;
  if (s < 45) return w('workbench.Row.justNow');
  if (s < 3600) return w('workbench.Row.minAgo', { n: Math.round(s / 60) });
  if (s < 86400) return w('workbench.Row.hAgo', { n: Math.round(s / 3600) });
  const days = Math.round(s / 86400);
  return days === 1 ? w('workbench.Row.yesterday') : w('workbench.Row.daysAgo', { n: days });
}

/** A clock time in Beijing, said so */
export const fmtTimeBj = (ms: number) => `${fmtTime(ms)} ${w('workbench.Row.beijingTime')}`;

/** "Half pay: …" or '' */
export function halfWhy(r: RowData) {
  const parts = (r.halfReasons || []).map(x =>
    x.kind === 'late'
      ? x.at
        ? w('workbench.Row.halfWhyLateAt', { time: fmtTime(x.at) })
        : w('workbench.Row.halfWhyLate')
      : x.kind === 'returned'
        ? w('workbench.Row.halfWhyReturned', { n: x.n })
        : x.by
          ? w('workbench.Row.halfWhyNotAttemptBy', { name: x.by, time: x.at ? fmtTime(x.at) : '' })
          : w('workbench.Row.halfWhyNotAttempt'),
  );
  return parts.length ? w('workbench.Row.halfWhy', { why: parts.join('; ') }) : '';
}
export function payText(r: RowData) {
  if (r.payMinor === null || r.test) return '';
  const half = r.halfPay ? ` · ${w('workbench.Row.halfPay')}` : '';
  const f = r.fees;
  if (!f) return `${w('workbench.Row.pay')} ${fmtCnyMinor(r.payMinor)}${half}`;
  return `${w('workbench.Row.pay')} ${fmtCnyMinor(f.base)}${half} − ${w('workbench.Row.reviewFeeRate', { count: f.count, fee: fmtCnyMinor(f.fee) })} → ${fmtCnyMinor(f.pay)}`;
}
export const abandonText = (r: RowData) =>
  w('workbench.Row.abandonConfirmFee', { fee: fmtCnyMinor(r.abandonFeeMinor || 0) });
export const releaseFixText = (r: RowData) =>
  r.releaseFeeMinor
    ? w('workbench.Row.releaseFixConfirm', { fee: fmtCnyMinor(r.releaseFeeMinor) })
    : w('workbench.Row.releaseConfirm');
export function releaseText(r: RowData) {
  const base = w('workbench.Row.releaseConfirm');
  const d = r.claimDue;
  if (r.test || !d || r.clockWaits) return base;
  return Date.now() < d.halfPayAt
    ? `${base} ${w('workbench.Row.releaseHalfAfter', { time: fmtTime(d.halfPayAt) })}`
    : `${base} ${w('workbench.Row.releaseAlreadyHalf')}`;
}

/** A reviewer's words; times in them as [m:ss] */
export const noteText = (note: NotePart[] | undefined) =>
  (note || [])
    .map(p => {
      const sec = p.sec ?? p.t;
      return sec === undefined ? p.text : `[${fmtClock(sec)}] ${p.text || ''}`;
    })
    .join('')
    .trim();

export const refusedText = (r: RowData) =>
  r.refused
    ? w(r.state === 'review' ? 'workbench.Row.replacementRefusedAt' : 'workbench.Row.uploadRefusedAt', {
        time: fmtTime(r.refused.at),
      })
    : '';

/** What is said in place of a shot that is not in the group any more: what the person did last, else what may have happened */
export const goneText = (last: { kind: string; text: string } | null): { title: string; text?: string } =>
  last?.kind === 'ok'
    ? { title: last.text }
    : { title: w('workbench.Row.thisTaskIsNoLonger'), text: w('workbench.Row.theDispatcherRemovedItOr') };
