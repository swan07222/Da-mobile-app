import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Icon } from '../../components';
import { c, fs, r as radius, type } from '../../theme';

/** The switch of a settings row, read out with the row's label */
export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <Switch
      trackColor={{ false: c.line, true: c.act }}
      thumbColor={value ? c.actInk : c.ink}
      value={value}
      accessibilityLabel={label}
      onValueChange={onChange}
    />
  );
}

/** A row of a group that opens something. stacked: large text on a narrow phone, so the note goes under the label */
export function LinkRow({
  label,
  note,
  last,
  stacked,
  onPress,
}: {
  label: string;
  note?: string;
  stacked?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, note].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [st.row, last && { borderBottomWidth: 0 }, pressed && { backgroundColor: c.hover }]}
    >
      <View style={stacked ? { flex: 1, gap: 4 } : st.side}>
        <Text style={[st.label, !stacked && { flex: 1 }]}>{label}</Text>
        {!!note && (
          <Text style={[st.hint, !stacked && { maxWidth: '45%' }]} numberOfLines={stacked ? 2 : 1}>
            {note}
          </Text>
        )}
      </View>
      <Icon name="chevron" size={16} color={c.muted} />
    </Pressable>
  );
}

export const st = StyleSheet.create({
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16 },
  title: { fontSize: fs.md, color: c.text, ...type(700) },
  notes: { fontSize: fs.base, color: c.text, lineHeight: 20, ...type(400) },
  hint: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
  // a list of settings, and one of its rows
  group: { overflow: 'hidden', backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 12,
    minHeight: 58,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { flexShrink: 1, lineHeight: 21, fontSize: fs.base, color: c.text, ...type(500) },
});
