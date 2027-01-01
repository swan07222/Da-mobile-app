// The workbench row as the website draws it (website areas/workbench/Row.tsx, WorkPanels.tsx, parts.tsx): its status chip and
// tags, who is responsible, the due date, length and pay, the one main deadline and the next step. The data is the website's
// own page props (backend/src/app/pages/_work.js).
import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { dayOf, fmtBytes, fmtDur, fmtTime } from '../../../services/format';
import { w } from '../../../services/i18n';
import { fmtTimeBj, leftText, memberOf, payText, relTime } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { Icon, Pill, Tag } from '../../components';
import { c, fs, type } from '../../theme';

const HOUR = 3600e3;
const DAY = 24 * HOUR;
/** Less time than this is shown in red */
export const SOON_MS = 30 * 60000;

/** How near the client's date is; null: none */
export const dueState = (r: RowData, now: number) =>
  r.dueMs > 0 ? (r.dueMs < now ? 'late' : r.dueMs - now < 2 * DAY ? 'soon' : 'ahead') : null;
/** client / project / package / folder */
export const whereOf = (r: RowData) => [r.client, r.production, r.project, r.folder].filter(Boolean).join(' / ');

/** The shot's name with its code after it, the tags, the status chip, who is responsible and the due date */
export function TitleLine({ r, now }: { r: RowData; now: number }) {
  let chip: React.ReactNode;
  if (r.state === 'todo') {
    chip = r.takenAt ? (
      <Pill
        tone="taken"
        text={`${r.takenBy ? w('workbench.Row.downloaded', { name: r.takenBy }) : w('workbench.Row.downloaded2')} · ${relTime(r.takenAt, now)}`}
      />
    ) : (
      <Pill
        tone="idle"
        text={r.claim === 'none' && !r.trialOf ? w('workbench.Row.toDoDownloadTakesIt') : w('common.toDo')}
      />
    );
  } else if (r.state === 'fix') chip = <Pill tone="bad" text={w('common.needsFix')} />;
  else if (r.state === 'review')
    chip = <Pill tone="review" text={r.sub?.team ? w('common.teamReview') : w('common.inReview')} />;
  else
    chip = (
      <Pill tone="pass" text={r.final || r.state === 'final' ? w('common.clientApproved') : w('common.approved2')} />
    );
  const done = r.state === 'approved' || r.state === 'final';
  const due = dueState(r, now);
  const split = r.code && r.name.endsWith(` · ${r.code}`);
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.name} numberOfLines={2}>
        {split ? (
          <>
            {r.name.slice(0, -r.code.length - 3)}
            <Text style={st.code}> · {r.code}</Text>
          </>
        ) : (
          r.name
        )}
      </Text>
      <View style={st.chips}>
        {r.sample ? <Tag sample text={w('workbench.Samples.tag')} /> : r.test ? <Tag text={w('common.test2')} /> : null}
        {chip}
        {r.trialOf && r.claim === 'none' ? (
          <Pill tone="other" text={w('workbench.Row.trialCopyOf', { name: r.trialOf })} />
        ) : null}
        {!done && r.claim === 'mine' && <Pill tone="mine" text={w('workbench.Row.youAreResponsible')} />}
        {!done && r.claim === 'other' && (
          <Pill tone="other" text={w('workbench.Row.responsible', { name: memberOf(r) })} />
        )}
        {due && (
          <Text
            style={[
              st.due,
              due === 'soon' && { color: c.warn, ...type(600) },
              due === 'late' && { color: c.red, ...type(600) },
            ]}
          >
            {due === 'late'
              ? w('workbench.Row.overdue', { date: dayOf(r.dueMs) })
              : w('workbench.Row.due', { date: dayOf(r.dueMs) })}
          </Text>
        )}
      </View>
    </View>
  );
}

/** file · length · pay · client / project / package / folder */
export function MetaLine({ r }: { r: RowData }) {
  const parts = [
    r.file,
    r.video ? (r.durationSec > 0 ? fmtDur(r.durationSec) : w('workbench.Row.lengthPending')) : '',
    r.video && r.durationSec > 0 ? payText(r) : '',
  ].filter(Boolean);
  const where = whereOf(r);
  return (
    <View style={{ gap: 2 }}>
      <Text style={st.meta} numberOfLines={2}>
        {parts.join('  ·  ')}
      </Text>
      {!!where && (
        <Text style={st.meta} numberOfLines={1}>
          {where}
        </Text>
      )}
    </View>
  );
}

/** Full pay has ended and it is the clock that runs: then the deadline line says so */
export const saysHalfPay = (r: RowData, now: number) =>
  !!r.claimDue &&
  !r.test &&
  !(r.state === 'fix' && r.claim === 'mine') &&
  !(r.claim === 'mine' && r.clockWaits) &&
  (r.late || now >= r.claimDue.halfPayAt);

/** One main deadline, a clock time in Beijing with the time left (Row.tsx Deadline). short: without what comes after it */
export function Deadline({ r, now, short }: { r: RowData; now: number; short?: boolean }) {
  const line = (text: string, late = false, small?: string) => (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 5 }}>
        <View style={{ marginTop: 3 }}>
          <Icon name="clock" size={14} color={late ? c.red : c.text2} />
        </View>
        <Text style={[st.deadline, late && { color: c.red, ...type(600) }]}>{text}</Text>
      </View>
      {!!small && !short && <Text style={st.small}>{small}</Text>}
    </View>
  );
  const d = r.claimDue;
  if (r.state === 'fix' && r.claim === 'mine') {
    if (r.next?.kind === 'appeal') return line(w('workbench.Row.fixClockPaused'));
    if (!r.fixDue) return null;
    const left = r.fixDue - now;
    return line(
      left > 0
        ? w('workbench.Row.fixDueAt', { time: fmtTimeBj(r.fixDue), left: leftText(left) })
        : w('workbench.Row.fixTimeIsUp'),
      left < SOON_MS,
    );
  }
  if (r.state === 'todo' && r.claim === 'none' && r.fullPayHours && !r.test)
    return line(w('workbench.Row.fullPayIfTaken', { h: String(Math.round(r.fullPayHours * 10) / 10) }));
  if (r.claim === 'mine' && r.clockWaits) return line(w('workbench.Row.clockWaits', { time: fmtTimeBj(r.clockWaits) }));
  if (!d) return null;
  const release = d.releaseAt !== null && d.releaseAt > now ? d.releaseAt : null;
  const soon = (ms: number) => ms - now < SOON_MS;
  if (r.test)
    return release
      ? line(w('workbench.Row.uploadBy', { time: fmtTimeBj(release), left: leftText(release - now) }), soon(release))
      : null;
  // the site has the last word: this clock ticks every 30 s, and the phone's may be wrong
  const past = r.late || now >= d.halfPayAt;
  if (!past)
    return line(
      w('workbench.Row.fullPayUntil', { time: fmtTimeBj(d.halfPayAt), left: leftText(d.halfPayAt - now) }),
      soon(d.halfPayAt),
      release ? w('workbench.Row.releasedAt', { time: fmtTimeBj(release) }) : undefined,
    );
  return line(
    release
      ? w('workbench.Row.fullPayEndedReleaseAt', { time: fmtTimeBj(release), left: leftText(release - now) })
      : w('workbench.Row.pastTheFullPayTime'),
    true,
  );
}

/** What to do now (Row.tsx NextStep) */
export function NextStep({ r, now }: { r: RowData; now: number }) {
  let body: React.ReactNode = null;
  if ((r.state === 'todo' || r.state === 'fix') && r.claim !== 'other' && !r.trialOf) {
    body =
      r.state === 'fix' && r.next?.kind === 'appeal' ? (
        w('workbench.Row.waitingForASecondReviewer')
      ) : r.state === 'fix' ? (
        <>
          {r.next && <Text style={type(700)}>{r.next.text} · </Text>}
          {w('workbench.Row.fixWhatTheReviewerNoted')}
        </>
      ) : r.claim === 'none' ? (
        w('workbench.Row.downloadTakeItThenUpload')
      ) : (
        w('workbench.Row.whenItIsDoneUpload')
      );
  } else if (r.state === 'review' && r.sub) {
    const h = Math.max(0, Math.floor((now - Date.parse(r.sub.at)) / HOUR));
    body = r.sub.team ? (
      <Text>
        <Text style={type(700)}>{r.next ? r.next.text : w('workbench.Row.waitingForYourTeam')}</Text>
        {' · '}
        {r.next?.movesAt && r.next.movesAt > now
          ? w('workbench.Row.movesToSiteReviewIn', { left: leftText(r.next.movesAt - now) })
          : w('workbench.Row.thenTheSiteReviewsIt')}
      </Text>
    ) : (
      <>
        {r.next && <Text style={type(700)}>{r.next.text} · </Text>}
        {h < 1
          ? w('workbench.Row.uploadedJustNowWaitingFor')
          : h < 24
            ? w('workbench.Row.waitingForTheReviewerFor', { n: h })
            : w('workbench.Row.waitingForTheReviewerFor2', { n: Math.floor(h / 24) })}
      </>
    );
  }
  if (!body) return null;
  return (
    <View style={[st.next, r.state === 'review' && { borderLeftColor: c.lineStrong }]}>
      <Text style={st.nextLbl}>{w('workbench.Row.next')}</Text>
      <Text style={st.nextText}>{body}</Text>
    </View>
  );
}

/** "uploaded by … at …, version, size" */
export function SubLine({ r }: { r: RowData }) {
  if (!r.sub || r.state === 'todo') return null;
  return (
    <Text style={st.meta}>
      {r.sub.by
        ? w('workbench.Row.uploadedBy', { time: fmtTime(r.sub.at), name: r.sub.by })
        : w('workbench.Row.uploaded', { time: fmtTime(r.sub.at) })}
      {'  ·  '}
      {r.sub.version}
      {'  ·  '}
      {fmtBytes(r.sub.size)}
    </Text>
  );
}

const st = StyleSheet.create({
  name: { fontSize: fs.md, color: c.text, lineHeight: 23, ...type(700) },
  code: { fontSize: fs.sm, color: c.muted, ...type(600, true) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  due: { fontSize: fs.xs, color: c.muted, ...type(400) },
  meta: { fontSize: fs.sm, color: c.muted, lineHeight: 20, ...type(400) },
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  deadline: { flex: 1, fontSize: fs.sm, color: c.text2, lineHeight: 20, ...type(400) },
  next: { gap: 3, borderLeftWidth: 3, borderLeftColor: c.act, paddingLeft: 10, paddingVertical: 2 },
  nextText: { fontSize: fs.sm, color: c.text, lineHeight: 20, ...type(400) },
  nextLbl: { fontSize: fs.xs, color: c.muted, ...type(700) },
});
