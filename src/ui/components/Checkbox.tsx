import { Pressable, StyleSheet, Text, View } from 'react-native';
import { c, fs, type } from '../theme';
import { Icon } from './Icon';

/** The tick box of a list row (the row itself is what one presses) */
export function Checkbox({ on, size = 24 }: { on: boolean; size?: number }) {
  return (
    <View style={[st.box, { width: size, height: size }, on && st.on]}>
      {on && <Icon name="check" size={14} color={c.onInk} />}
    </View>
  );
}

/** A tick box with its words, to agree to something */
export function Tick({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={() => onChange(!on)}
      style={({ pressed }) => [st.tick, pressed && { opacity: 0.6 }]}
    >
      <Checkbox on={on} />
      <Text style={st.words}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  box: { borderRadius: 4, borderWidth: 1, borderColor: c.lineStrong, alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: c.ink, borderColor: c.ink },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 6 },
  words: { flex: 1, fontSize: fs.sm, lineHeight: 20, color: c.text, ...type(500) },
});
