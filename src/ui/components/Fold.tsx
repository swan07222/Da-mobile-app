import { Pressable, StyleSheet, Text, View } from 'react-native';
import { c, fs, type } from '../theme';
import { Icon } from './Icon';

/** The arrow of something that opens below it: to the right while closed, down while open */
export function FoldArrow({ open, size = 16 }: { open: boolean; size?: number }) {
  return (
    <View style={open && { transform: [{ rotate: '90deg' }] }}>
      <Icon name="chevron" size={size} color={c.muted} />
    </View>
  );
}

/** A line that opens what stands below it */
export function FoldLine({ title, open, onPress }: { title: string; open: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [st.line, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
    >
      <FoldArrow open={open} />
      <Text style={st.title}>{title}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1, fontSize: fs.sm, color: c.ink, ...type(600) },
});
