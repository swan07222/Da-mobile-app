import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayOf, fmtDur } from '../../../services/format';
import { w } from '../../../services/i18n';
import { shotPath } from '../../../services/tasks/jobs';
import { memberOf, payShort, refusedText } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { Icon, Pill, SiteImage, Tag } from '../../components';
import { c, fs, r as radius, type } from '../../theme';
import { Deadline, dueState, whereOf } from './rowParts';
import type { ShotNote } from './useShotNotes';

/**
 * One shot in the list: its picture and file name, whose it is, and what is urgent. How it stands in full is on its own screen.
 * Memoized, so typing in the search box or opening a menu does not redraw every row. where: the list has more than one project;
 * note: a file of it on its way, or cut off (useShotNotes.ts)
 */
export const TaskRow = memo(function TaskRow({
  org,
  r,
  now,
  where,
  note,
  open,
}: {
  org: string;
  r: RowData;
  now: number;
  where: boolean;
  note?: ShotNote;
  open: (r: RowData) => void;
}) {
  const working = r.state === 'todo' || r.state === 'fix';
  const mine = working && r.claim === 'mine';
  const due = dueState(r, now);
  const facts = [r.code, r.video && r.durationSec > 0 ? payShort(r) : ''].filter(Boolean).join(' · ');
  const reason =
    r.state === 'fix' && r.review
      ? r.review.reasons ||
        r.review.note
          .map(p => p.text)
          .join('')
          .trim() ||
        w('workbench.Row.noReasonGivenContactThe')
      : '';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open(r)}
      style={({ pressed }) => [
        st.row,
        { borderLeftColor: r.state === 'fix' ? c.red : mine ? c.act : c.lineStrong },
        pressed && { backgroundColor: c.hover },
      ]}
    >
      <View style={st.top}>
        {r.video && (
          <View style={st.picture}>
            {r.thumb ? (
              <SiteImage path={`${shotPath(org, r.id)}/thumb`} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
              <Icon name="play" size={20} color="#fff" />
            )}
            <Text style={st.length}>
              {r.durationSec > 0 ? fmtDur(r.durationSec) : w('workbench.Row.lengthPending')}
            </Text>
          </View>
        )}
        <View style={st.about}>
          <Text style={st.name} numberOfLines={2}>
            {r.file || r.name}
          </Text>
          <Text style={st.meta} numberOfLines={1}>
            {facts}
            {due && (
              <Text style={due === 'late' ? st.late : due === 'soon' ? st.soon : undefined}>
                {facts ? ' · ' : ''}
                {w(due === 'late' ? 'workbench.Row.overdue' : 'workbench.Row.due', { date: dayOf(r.dueMs) })}
              </Text>
            )}
          </Text>
          <View style={st.chips}>
            {r.sample ? <Tag sample text={w('workbench.Samples.tag')} /> : r.test && <Tag text={w('common.test2')} />}
            {!!r.trialOf && <Pill tone="other" text={w('workbench.Row.trialCopyOf', { name: r.trialOf })} />}
            {mine && <Pill tone="act" text={w('workbench.Row.youAreResponsible')} />}
            {r.claim === 'other' && <Pill tone="other" text={memberOf(r)} />}
            {working && r.claim === 'none' && !r.trialOf && <Pill tone="none" text={memberOf(r)} />}
            {r.state === 'review' && r.sub?.team && <Pill tone="review" text={w('common.teamReview')} />}
            {r.state === 'approved' && r.final && <Pill tone="pass" text={w('common.clientApproved')} />}
          </View>
        </View>
      </View>
      {where && (
        <Text style={st.meta} numberOfLines={1}>
          {whereOf(r)}
        </Text>
      )}
      {mine && <Deadline r={r} now={now} short />}
      {!!reason && (
        <Text style={st.fixNote} numberOfLines={2}>
          {reason}
        </Text>
      )}
      {note && (
        <View style={st.note}>
          <Icon name={note.icon} size={15} color={c.warn} />
          <Text style={st.noteText}>{note.text}</Text>
        </View>
      )}
      {!!r.refused && (
        <Text style={st.refused} numberOfLines={2}>
          {refusedText(r)}
        </Text>
      )}
    </Pressable>
  );
});

const st = StyleSheet.create({
  row: {
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 12,
    gap: 8,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderLeftWidth: 4,
    borderRadius: radius,
  },
  top: { flexDirection: 'row', gap: 12 },
  // (always on black, like every video)
  picture: {
    width: 112,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: '#0a0a0a',
    overflow: 'hidden',
  },
  length: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    maxWidth: 104,
    paddingHorizontal: 4,
    borderRadius: 3,
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.65)',
    fontSize: 11,
    ...type(600),
  },
  about: { flex: 1, gap: 4 },
  name: { fontSize: fs.base, lineHeight: 20, color: c.text, ...type(700) },
  meta: { fontSize: 13, lineHeight: 18, color: c.muted, ...type(400) },
  soon: { color: c.warn, ...type(600) },
  late: { color: c.red, ...type(600) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  fixNote: {
    fontSize: fs.sm,
    lineHeight: 19,
    color: c.bad,
    backgroundColor: c.badSoft,
    padding: 8,
    borderRadius: radius,
    ...type(400),
  },
  note: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, color: c.warn, ...type(600) },
  refused: { fontSize: fs.xs, lineHeight: 17, color: c.bad, ...type(400) },
});
