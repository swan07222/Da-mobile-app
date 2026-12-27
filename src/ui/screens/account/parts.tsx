import { Pressable, StyleSheet, Switch, Text } from 'react-native';
import { Icon } from '../../components';
import { c, fs, r as radius, type } from '../../theme';

/** The switch of a settings row, read out with the row's label */
export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <Switch
      trackColor={{ false: c.line, true: c.act }}
      thumbColor={c.ink}
      value={value}
      accessibilityLabel={label}
      onValueChange={onChange}
    />
  );
}

/** A row of a group that opens something */
export function LinkRow({
  label,
  note,
  last,
  onPress,
}: {
  label: string;
  note?: string;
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
      <Text style={[st.label, { flex: 1 }]}>{label}</Text>
      {!!note && (
        <Text style={[st.hint, { maxWidth: '45%' }]} numberOfLines={1}>
          {note}
        </Text>
      )}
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
  label: { flexShrink: 1, lineHeight: 21, fontSize: fs.base, color: c.text, ...type(500) },
});
