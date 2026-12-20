// The workbench row as the website draws it (website areas/workbench/Row.tsx, WorkPanels.tsx, parts.tsx): its status chip and
// tags, who is responsible, the due date, length and pay, why the pay is halved, the one main deadline, the next step, the
// reviewer's note, and the words for the confirms. The data is the website's own page props (backend/src/app/pages/_work.js).
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { authHeaders, page } from './api';
import { currentSite } from './config';
import { dayOf, fmtBytes, fmtClock, fmtCnyMinor, fmtDur, fmtTime } from './format';
import { w } from './i18n';
import { WorkTab } from './notify';
import { c, fs, r as radius, type } from './theme';
import { Pill, Tag } from './ui';
import { Icon } from './icons';

export type NotePart = { text: string; sec?: number; t?: number };
export type Mark = { id: string; t: number; note: string };
export type RowData = {
  id: string; code: string; name: string; file: string; size: number; project: string; projectId: string; folder: string;
  productionId: string; production: string; clientId: string; client: string;
  state: WorkTab; final?: boolean; phase: string; test: boolean; sample?: boolean; trialOf?: string; repair: boolean;
  next: { kind: string; text: string; movesAt?: number | null } | null;
  claim: 'none' | 'mine' | 'other'; claimName: string; claimAt: string; takenAt: number; takenBy: string;
  video: boolean; thumb: boolean; durationSec: number; payMinor: number | null; halfPay: boolean;
  fees?: { count: number; base: number; fee: number; pay: number } | null;
  halfReasons?: { kind: 'late' | 'returned' | 'notAttempt'; at: number | null; n: number; by: string }[];
  fullPayHours?: number | null; refused?: { at: string; text: string } | null; clockWaits?: number | null; abandonFeeMinor?: number;
  timeMs: number; day: string; dayLabel: string; dueMs: number; pkg: string; zip: string; late: boolean;
  claimDue: { halfPayAt: number; releaseAt: number | null } | null; fixDue?: number | null; releaseFeeMinor?: number;
  sub: { name: string; at: string; by: string; sha: string; version: string; size: number; team: boolean; comparison: boolean; mine: boolean; own?: boolean } | null;
  review: { team: boolean; by: string; at: string; reasons: string; note: NotePart[]; marks: Mark[]; upheld: { at: string; note: NotePart[] } | null } | null;
  canAppeal: boolean; canAbandon: boolean; canFinalAbandon: boolean; compare: string; rejected: string;
  withdraw?: 'ok' | 'locked' | ''; withdrawId?: string;
};
export type Mine = { open: number; max: number; fixes: number; releaseAt: number | null; halfPayAt: number | null; fixAt: number | null };
export type WorkTabItem = { key: WorkTab; href: string; label: string; n: number };
export type WorkPage = {
  org: { id: string; name: string }; tab: WorkTab; tabs: WorkTabItem[];
  summary: { approved: number; total: number; review: number; totalSec: number; nextDue: string; hasTest: boolean };
  rows: RowData[]; paged: { page: number; pages: number; total: number }; q?: string;
  member: boolean; manyMembers: boolean; mine: Mine | null; message: string; errorMsg: string;
  uploaded: { code: string; team: boolean } | null; qUnread: number;
};

export const TAB_ORDER: WorkTab[] = ['todo', 'fix', 'review', 'approved', 'final'];
export const tabPath = (org: string, tab: WorkTab) => `/${encodeURIComponent(org)}/work${tab === 'todo' ? '' : `/${tab}`}`;
/** The tab names the site's workbench uses */
export const tabName = (k: string) => ({ todo: w('common.toDo'), fix: w('common.needsFix'), review: w('common.inReview'), approved: w('common.approved2'), final: w('common.clientApproved') } as Record<string, string>)[k] || k;

/** One tab of the workbench page, as data (extra: ?page= / ?q= / ?find=) */
export async function loadWork(org: string, tab: WorkTab, extra = ''): Promise<WorkPage> {
  return (await page<WorkPage>(tabPath(org, tab) + extra)).props;
}

const HOUR = 3600e3;
const DAY = 24 * HOUR;

/** The time now, again every 30 s (the site's useClock) */
export function useNow(every = 30000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), every); return () => clearInterval(i); }, [every]);
  return now;
}

export const memberOf = (r: RowData) => r.claimName || w('workbench.Row.notTakenYet');
export const isOverdue = (r: RowData, now: number) => r.claim === 'mine' && r.state === 'todo' && !r.test && Boolean(r.claimDue) && now >= r.claimDue!.halfPayAt;

/** "2 h 5 min"; never below one minute */
export function leftText(ms: number) {
  const min = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(min / 60);
  if (!h) return w('workbench.Row.leftM', { m: min });
  return min % 60 ? w('workbench.Row.leftHm', { h, m: min % 60 }) : w('workbench.Row.leftH', { h });
}
function relTime(ms: number, now: number) {
  const s = Math.max(0, now - ms) / 1000;
  if (s < 45) return w('workbench.Row.justNow');
  if (s < 3600) return w('workbench.Row.minAgo', { n: Math.round(s / 60) });
  if (s < 86400) return w('workbench.Row.hAgo', { n: Math.round(s / 3600) });
  const days = Math.round(s / 86400);
  return days === 1 ? w('workbench.Row.yesterday') : w('workbench.Row.daysAgo', { n: days });
}
const bj = (ms: number) => `${fmtTime(ms)} ${w('workbench.Row.beijingTime')}`;
export const fmtTimeBj = bj;

/** "Half pay: …" or '' */
export function halfWhy(r: RowData) {
  const parts = (r.halfReasons || []).map((x) => (x.kind === 'late' ? (x.at ? w('workbench.Row.halfWhyLateAt', { time: fmtTime(x.at) }) : w('workbench.Row.halfWhyLate'))
    : x.kind === 'returned' ? w('workbench.Row.halfWhyReturned', { n: x.n })
      : x.by ? w('workbench.Row.halfWhyNotAttemptBy', { name: x.by, time: x.at ? fmtTime(x.at) : '' }) : w('workbench.Row.halfWhyNotAttempt')));
  return parts.length ? w('workbench.Row.halfWhy', { why: parts.join('; ') }) : '';
}
export function payText(r: RowData) {
  if (r.payMinor === null || r.test) return '';
  const half = r.halfPay ? ` · ${w('workbench.Row.halfPay')}` : '';
  const f = r.fees;
  if (!f) return `${w('workbench.Row.pay')} ${fmtCnyMinor(r.payMinor)}${half}`;
  return `${w('workbench.Row.pay')} ${fmtCnyMinor(f.base)}${half} − ${w('workbench.Row.reviewFeeRate', { count: f.count, fee: fmtCnyMinor(f.fee) })} → ${fmtCnyMinor(f.pay)}`;
}
export const abandonText = (r: RowData) => w('workbench.Row.abandonConfirmFee', { fee: fmtCnyMinor(r.abandonFeeMinor || 0) });
export const releaseFixText = (r: RowData) => (r.releaseFeeMinor ? w('workbench.Row.releaseFixConfirm', { fee: fmtCnyMinor(r.releaseFeeMinor) }) : w('workbench.Row.releaseConfirm'));
export function releaseText(r: RowData) {
  const base = w('workbench.Row.releaseConfirm');
  const d = r.claimDue;
  if (r.test || !d || r.clockWaits) return base;
  return Date.now() < d.halfPayAt ? `${base} ${w('workbench.Row.releaseHalfAfter', { time: fmtTime(d.halfPayAt) })}` : `${base} ${w('workbench.Row.releaseAlreadyHalf')}`;
}

/** The shot's name with its code after it, the tags, the status chip, who is responsible and the due date */
export function TitleLine({ r, now }: { r: RowData; now: number }) {
  let chip: React.ReactNode;
  if (r.state === 'todo') {
    chip = r.takenAt
      ? <Pill tone="taken" text={`${r.takenBy ? w('workbench.Row.downloaded', { name: r.takenBy }) : w('workbench.Row.downloaded2')} · ${relTime(r.takenAt, now)}`} />
      : <Pill tone="idle" text={r.claim === 'none' && !r.trialOf ? w('workbench.Row.toDoDownloadTakesIt') : w('common.toDo')} />;
  } else if (r.state === 'fix') chip = <Pill tone="bad" text={w('common.needsFix')} />;
  else if (r.state === 'review') chip = <Pill tone="info" text={r.sub?.team ? w('common.teamReview') : w('common.inReview')} />;
  else chip = <Pill tone="pass" text={r.final || r.state === 'final' ? w('common.clientApproved') : w('common.approved2')} />;
  const done = r.state === 'approved' || r.state === 'final';
  const due = r.dueMs > 0 ? (r.dueMs < now ? 'late' : r.dueMs - now < 2 * DAY ? 'soon' : '') : null;
  const split = r.code && r.name.endsWith(` · ${r.code}`);
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.name} numberOfLines={2}>
        {split ? <>{r.name.slice(0, -r.code.length - 3)}<Text style={s.code}> · {r.code}</Text></> : r.name}
      </Text>
      <View style={s.chips}>
        {r.sample ? <Tag sample text={w('workbench.Samples.tag')} /> : r.test ? <Tag text={w('common.test2')} /> : null}
        {chip}
        {r.trialOf && r.claim === 'none' ? <Pill tone="other" text={w('workbench.Row.trialCopyOf', { name: r.trialOf })} /> : null}
        {!done && r.claim === 'mine' && <Pill tone="mine" text={w('workbench.Row.youAreResponsible')} />}
        {!done && r.claim === 'other' && <Pill tone="other" text={w('workbench.Row.responsible', { name: memberOf(r) })} />}
        {due !== null && (
          <Text style={[s.due, due === 'soon' && { color: c.warn, ...type(600) }, due === 'late' && { color: c.red, ...type(600) }]}>
            {due === 'late' ? w('workbench.Row.overdue', { date: dayOf(r.dueMs) }) : w('workbench.Row.due', { date: dayOf(r.dueMs) })}
          </Text>
        )}
      </View>
    </View>
  );
}

/** file · length · pay · client / project / package / folder */
export function MetaLine({ r }: { r: RowData }) {
  const parts = [r.file, r.video ? (r.durationSec > 0 ? fmtDur(r.durationSec) : w('workbench.Row.lengthPending')) : '', r.video && r.durationSec > 0 ? payText(r) : ''].filter(Boolean);
  const where = `${r.client ? `${r.client} / ` : ''}${r.production ? `${r.production} / ` : ''}${r.project}${r.folder ? ` / ${r.folder}` : ''}`;
  return (
    <View style={{ gap: 2 }}>
      <Text style={s.meta} numberOfLines={2}>{parts.join('  ·  ')}</Text>
      {!!where.trim() && <Text style={s.meta} numberOfLines={1}>{where}</Text>}
    </View>
  );
}

/** One main deadline, a clock time in Beijing with the time left (Row.tsx Deadline) */
export function Deadline({ r, now }: { r: RowData; now: number }) {
  const line = (text: string, late = false, small?: string) => (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <Icon name="clock" size={14} color={late ? c.red : c.text2} />
        <Text style={[s.deadline, late && { color: c.red, ...type(600) }]}>{text}</Text>
      </View>
      {!!small && <Text style={s.small}>{small}</Text>}
    </View>
  );
  const d = r.claimDue;
  if (r.state === 'fix' && r.claim === 'mine') {
    if (r.next?.kind === 'appeal') return line(w('workbench.Row.fixClockPaused'));
    if (!r.fixDue) return null;
    const left = r.fixDue - now;
    return line(left > 0 ? w('workbench.Row.fixDueAt', { time: bj(r.fixDue), left: leftText(left) }) : w('workbench.Row.fixTimeIsUp'), left < 30 * 60000);
  }
  if (r.state === 'todo' && r.claim === 'none' && r.fullPayHours && !r.test) return line(w('workbench.Row.fullPayIfTaken', { h: String(Math.round(r.fullPayHours * 10) / 10) }));
  if (r.claim === 'mine' && r.clockWaits) return line(w('workbench.Row.clockWaits', { time: bj(r.clockWaits) }));
  if (!d) return null;
  const release = d.releaseAt !== null && d.releaseAt > now ? d.releaseAt : null;
  const soon = (ms: number) => ms - now < 30 * 60000;
  if (r.test) return release ? line(w('workbench.Row.uploadBy', { time: bj(release), left: leftText(release - now) }), soon(release)) : null;
  const past = now >= d.halfPayAt;
  if (!past) return line(w('workbench.Row.fullPayUntil', { time: bj(d.halfPayAt), left: leftText(d.halfPayAt - now) }), soon(d.halfPayAt), release ? w('workbench.Row.releasedAt', { time: bj(release) }) : undefined);
  return line(release ? w('workbench.Row.fullPayEndedReleaseAt', { time: bj(release), left: leftText(release - now) }) : w('workbench.Row.pastTheFullPayTime'), true);
}

/** What to do now (Row.tsx NextStep) */
export function NextStep({ r, now }: { r: RowData; now: number }) {
  let body: React.ReactNode = null;
  if ((r.state === 'todo' || r.state === 'fix') && r.claim !== 'other' && !r.trialOf) {
    body = r.state === 'fix' && r.next?.kind === 'appeal' ? w('workbench.Row.waitingForASecondReviewer')
      : r.state === 'fix' ? <>{r.next && <Text style={type(700)}>{r.next.text} · </Text>}{w('workbench.Row.fixWhatTheReviewerNoted')}</>
        : r.claim === 'none' ? w('workbench.Row.downloadTakeItThenUpload') : w('workbench.Row.whenItIsDoneUpload');
  } else if (r.state === 'review' && r.sub) {
    const h = Math.max(0, Math.floor((now - Date.parse(r.sub.at)) / HOUR));
    body = r.sub.team
      ? <><Text style={type(700)}>{r.next ? r.next.text : w('workbench.Row.waitingForYourTeam')}</Text> · {r.next?.movesAt && r.next.movesAt > now ? w('workbench.Row.movesToSiteReviewIn', { left: leftText(r.next.movesAt - now) }) : w('workbench.Row.thenTheSiteReviewsIt')}</>
      : <>{r.next && <Text style={type(700)}>{r.next.text} · </Text>}{h < 1 ? w('workbench.Row.uploadedJustNowWaitingFor') : h < 24 ? w('workbench.Row.waitingForTheReviewerFor', { n: h }) : w('workbench.Row.waitingForTheReviewerFor2', { n: Math.floor(h / 24) })}</>;
  }
  if (!body) return null;
  return (
    <View style={[s.next, r.state === 'review' && { borderLeftColor: c.lineStrong }]}>
      <Text style={s.nextText}><Text style={s.nextLbl}>{w('workbench.Row.next')}  </Text>{body}</Text>
    </View>
  );
}

/** A reviewer's words; times in them as [m:ss] */
export const noteText = (note: NotePart[] | undefined) => (note || []).map((p) => {
  const sec = p.sec ?? p.t;
  return sec === undefined ? p.text : `[${fmtClock(sec)}] ${p.text || ''}`;
}).join('').trim();

/** The reviewer's note: red box for a shot sent back, grey for a passed one with words (Row.tsx ReviewNote, without the appeal) */
export function ReviewNote({ r, base, children }: { r: RowData; base: string; children?: React.ReactNode }) {
  const v = r.review;
  if (!v) return null;
  const marks = v.marks.length > 0 && (
    <View style={{ marginTop: 8, gap: 8 }}>
      <Text style={s.small}>{w('workbench.Row.markedFramesClickAnImage', { n: v.marks.length })}</Text>
      {v.marks.map((m) => (
        <View key={m.id}>
          <Image source={{ uri: `${currentSite()}${base}/marks/${encodeURIComponent(m.id)}`, headers: authHeaders() }} style={s.mark} resizeMode="contain" />
          <Text style={s.small}>{fmtClock(m.t)}{m.note ? ` · ${m.note}` : ''}</Text>
        </View>
      ))}
    </View>
  );
  if (r.state === 'approved' || r.state === 'final') {
    if (!v.note.length && !v.marks.length) return null;
    return (
      <View style={[s.note, { backgroundColor: c.okSoft, borderColor: c.okLine }]}>
        <Text style={s.noteHead}><Text style={type(700)}>{w('workbench.Row.reviewerNote')}</Text> · {v.by} · {fmtTime(v.at)}</Text>
        {v.note.length > 0 && <Text selectable style={s.noteText}>{noteText(v.note)}</Text>}
        {marks}
      </View>
    );
  }
  return (
    <View style={[s.note, { backgroundColor: c.badSoft, borderColor: c.badLine }]}>
      <Text style={[s.noteHead, { color: c.bad }]}><Text style={type(700)}>{v.team ? w('workbench.Row.teamReviewerNote') : w('workbench.Row.reviewerNote')}</Text> · {fmtTime(v.at)}{v.reasons ? ` · ${v.reasons}` : ''}</Text>
      {!!v.marks[0] && <Text style={s.noteText}><Text style={type(700)}>{w('workbench.Row.firstIssueAt', { time: fmtClock(v.marks[0].t) })}</Text>{v.marks[0].note ? ` · ${v.marks[0].note}` : ''}</Text>}
      <Text selectable style={s.noteText}>{v.note.length ? noteText(v.note) : w('workbench.Row.noReasonGivenContactThe')}</Text>
      {marks}
      {v.upheld && (
        <>
          <Text style={[s.noteText, { marginTop: 8 }]}><Text style={type(700)}>{w('workbench.Row.secondCheckRejectionKept')}</Text> · {fmtTime(v.upheld.at)}</Text>
          <Text selectable style={s.noteText}>{noteText(v.upheld.note)}</Text>
        </>
      )}
      {children}
    </View>
  );
}

/** "uploaded by … at …, version, size" */
export function SubLine({ r }: { r: RowData }) {
  if (!r.sub || r.state === 'todo') return null;
  return (
    <Text style={s.meta}>
      {r.sub.by ? w('workbench.Row.uploadedBy', { time: fmtTime(r.sub.at), name: r.sub.by }) : w('workbench.Row.uploaded', { time: fmtTime(r.sub.at) })}
      {'  ·  '}{r.sub.version}{'  ·  '}{fmtBytes(r.sub.size)}
    </Text>
  );
}

/** The left border of a row by its state (org.css .wk-row.is-*) */
export const rowAccent = (r: RowData) => (r.state === 'fix' ? c.red : r.state === 'todo' ? (r.phase === 'taken' ? c.work : c.lineStrong) : c.ink);

export const s = StyleSheet.create({
  name: { fontSize: fs.md, color: c.text, lineHeight: 21, ...type(700) },
  code: { color: c.muted, ...type(600, true) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  due: { fontSize: fs.xs, color: c.muted, ...type(400) },
  meta: { fontSize: 13, color: c.muted, lineHeight: 19, ...type(400) },
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  deadline: { flex: 1, fontSize: fs.sm, color: c.text2, lineHeight: 19, ...type(400) },
  next: { borderLeftWidth: 3, borderLeftColor: c.act, paddingLeft: 10, paddingVertical: 2 },
  nextText: { fontSize: fs.sm, color: c.text, lineHeight: 20, ...type(400) },
  nextLbl: { fontSize: fs.xs, color: c.muted, ...type(700) },
  note: { borderWidth: 1, borderRadius: radius, padding: 12, gap: 4 },
  noteHead: { fontSize: fs.sm, color: c.text, ...type(400) },
  noteText: { fontSize: fs.sm, color: c.text, lineHeight: 20, ...type(400) },
  mark: { width: '100%', height: 190, backgroundColor: '#000', borderRadius: radius },
});
