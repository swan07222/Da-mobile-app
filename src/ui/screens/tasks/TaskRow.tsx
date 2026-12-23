import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import { refusedText } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { Icon } from '../../components';
import { c, fs, r as radius, type } from '../../theme';
import { Deadline, MetaLine, rowAccent, TitleLine } from './rowParts';

/** One shot in the list; memoized, so typing in the search box or opening a menu does not redraw every row */
export const TaskRow = memo(function TaskRow({
  r,
  now,
  open,
}: {
  r: RowData;
  now: number;
  open: (r: RowData) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open(r)}
      style={({ pressed }) => [
        st.row,
        { borderLeftColor: rowAccent(r) },
        r.phase === 'taken' && r.state === 'todo' && { backgroundColor: c.workSoft },
        pressed && { backgroundColor: c.hover },
      ]}
    >
      <TitleLine r={r} now={now} />
      <MetaLine r={r} />
      {(r.state === 'todo' || r.state === 'fix') && <Deadline r={r} now={now} />}
      {r.state === 'fix' && !!r.review && (
        <Text style={st.fixNote} numberOfLines={2}>
          {r.review.reasons ||
            r.review.note
              .map(p => p.text)
              .join('')
              .trim() ||
            w('workbench.Row.noReasonGivenContactThe')}
        </Text>
      )}
      <View style={st.openShot}>
        <Text style={st.openLabel}>
          {r.state === 'todo' && r.claim === 'mine' && !r.trialOf ? t.uploadShot : t.openShot}
        </Text>
        <Icon name="chevron" color={c.muted} size={16} />
      </View>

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
    marginBottom: 12,
    padding: 16,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderLeftWidth: 3,
    borderRadius: radius,
  },
  openShot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderTopColor: c.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  openLabel: { color: c.ink, fontSize: fs.sm, flexShrink: 1, ...type(600) },
  fixNote: {
    fontSize: fs.sm,
    color: c.bad,
    backgroundColor: c.badSoft,
    padding: 8,
    borderRadius: radius,
    ...type(400),
  },
  refused: { fontSize: fs.xs, color: c.bad, ...type(400) },
});
