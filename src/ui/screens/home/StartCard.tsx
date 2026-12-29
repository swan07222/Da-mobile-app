// The newcomer's way to their first steps, above the tabs until they have handed in real work
import { Pressable, StyleSheet, Text } from 'react-native';
import type { Checklist } from '../../../services/features';
import { go } from '../../../services/notify';
import { words } from '../../components';
import { c } from '../../theme';

export function StartCard({ list }: { list: Checklist | null }) {
  if (!list?.show) return null;
  const next = list.steps.find(x => x.state === 'current');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => go({ name: 'Checklist' })}
      style={({ pressed }) => [st.card, pressed && { backgroundColor: c.hover }]}
    >
      <Text style={words.who}>{`${list.title} · ${list.progress}`}</Text>
      {!!next && <Text style={words.meta}>{next.title}</Text>}
    </Pressable>
  );
}

const st = StyleSheet.create({
  card: {
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderColor: c.line,
    paddingHorizontal: 18,
    paddingVertical: 10,
    minHeight: 48,
  },
});
