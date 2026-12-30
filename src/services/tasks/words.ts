// What the workbench says about a shot (website areas/workbench/Row.tsx): its tab, who has it, the time left, the pay and
// why it is halved, and the words of the confirms.
import { fmtClock, fmtCnyMinor, fmtMinute, fmtTime } from '../format';
import { inARow, t, w } from '../i18n';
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
  r.claim === 'mine' && r.state === 'todo' && !r.test && r.claimDue != null && (r.late || now >= r.claimDue.halfPayAt);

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

/** A clock time in Beijing, said so: a deadline next year keeps its time of day */
export const fmtTimeBj = (v: Parameters<typeof fmtMinute>[0]) => `${fmtMinute(v)} ${w('workbench.Row.beijingTime')}`;

/** "Half pay: …" or '' */
export function halfWhy(r: RowData) {
  const parts = (r.halfReasons || []).map(x =>
    x.kind === 'late'
      ? x.retaken
        ? t.halfRetaken
        : x.at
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
/** What the shot pays now, in the list */
export const payShort = (r: RowData) =>
  r.payMinor === null || r.test
    ? ''
    : fmtCnyMinor(r.fees?.pay ?? r.payMinor) + (r.halfPay ? ` · ${w('workbench.Row.halfPay')}` : '');
export function payText(r: RowData) {
  if (r.payMinor === null || r.test) return '';
  const half = r.halfPay ? ` · ${w('workbench.Row.halfPay')}` : '';
  const f = r.fees;
  if (!f) return `${w('workbench.Row.pay')} ${fmtCnyMinor(r.payMinor)}${half}`;
  return `${w('workbench.Row.pay')} ${fmtCnyMinor(f.base)}${half} − ${w('workbench.Row.reviewFeeRate', { count: f.count, fee: fmtCnyMinor(f.fee), pct: f.pct ?? 3 })} → ${fmtCnyMinor(f.pay)}`;
}
/**
 * What giving a shot up does, said before it happens: where it goes, what it costs (this round's review fees), and that taking
 * it back after full pay ends keeps half pay (website areas/workbench/row/rules.ts giveUpText)
 */
export function giveUpText(r: RowData) {
  const fee = r.giveUpFeeMinor || 0;
  const cost = fee ? w('workbench.Row.giveUpFee', { fee: fmtCnyMinor(fee) }) : w('workbench.Row.giveUpFree');
  if (r.giveUp === 'repair') return inARow(w('workbench.Row.giveUpRepair'), cost);
  const base = inARow(w('workbench.Row.giveUpGroup'), cost);
  const d = r.claimDue;
  if (fee || r.test || !d || r.clockWaits) return base;
  return inARow(
    base,
    // (still ahead, so it keeps its time of day in another year: at New Year that is hours away)
    Date.now() < d.halfPayAt
      ? w('workbench.Row.releaseHalfAfter', { time: fmtMinute(d.halfPayAt) })
      : w('workbench.Row.releaseAlreadyHalf'),
  );
}

/** A reviewer's words. A part with a time is the time as the site found it in the text ("0:02"): once, in brackets */
export const noteText = (note: NotePart[] | undefined) =>
  (note || [])
    .map(p => {
      const sec = p.sec ?? p.t;
      if (sec === undefined) return p.text;
      const rest = /^\W*\d+(?::\d+)*(?:\.\d+)?\W*$/.test(p.text || '') ? '' : ` ${p.text || ''}`;
      return `[${fmtClock(sec)}]${rest}`;
    })
    .join('')
    .trim();

export const refusedText = (r: RowData) =>
  r.refused
    ? w(r.state === 'review' ? 'workbench.Row.replacementRefusedAt' : 'workbench.Row.uploadRefusedAt', {
        time: fmtTime(r.refused.at),
      })
    : '';

/** What is wrong with a ZIP, a line for each thing: the site says it in one, "2 fixes: this | that" */
export const whyText = (text: string) =>
  `${w('workbench.QuickUpload.details')}: ${text.includes(' | ') ? text.replace(/[:：] ?/, m => `${m.trim()}\n`).replaceAll(' | ', '\n') : text}`;

/** What is said in place of a shot that is not in the group any more: what the person did last, else what may have happened */
export const goneText = (last: { kind: string; text: string } | null): { title: string; text?: string } =>
  last?.kind === 'ok'
    ? { title: last.text }
    : { title: w('workbench.Row.thisTaskIsNoLonger'), text: w('workbench.Row.theDispatcherRemovedItOr') };
