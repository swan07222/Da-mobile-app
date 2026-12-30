import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { go } from '../../../services/notify';
import type { SitePage } from '../../../services/places';
import { Badge, Icon } from '../../components';
import { c, dark, fs, r as radius, type } from '../../theme';

/** The switch of a settings row, read out with the row's label */
export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (on: boolean) => void }) {
  return (
    <Switch
      // (off: a light knob on a grey track, so it does not look like the dark track of on)
      trackColor={{ false: dark ? c.line : c.lineStrong, true: c.act }}
      thumbColor={value ? c.actInk : dark ? c.muted : c.surface}
      value={value}
      accessibilityLabel={label}
      onValueChange={onChange}
    />
  );
}

/** Opens a page of the site the app has no screen for, under the menu's name for it (screens/site/SitePage.tsx) */
export const openPage = (page: SitePage) => go({ name: 'Site', params: { path: page.href, title: page.name } });

/** A row of a group that opens something. stacked: large text on a narrow phone, so the note goes under the label */
export function LinkRow({
  label,
  note,
  waiting,
  last,
  stacked,
  onPress,
}: {
  label: string;
  note?: string;
  /** How much waits there for the person */
  waiting?: number;
  stacked?: boolean;
  last?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, note, waiting].filter(Boolean).join(', ')}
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
      {!!waiting && <Badge n={waiting} />}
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
