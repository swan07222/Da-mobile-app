import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtBytes } from '../../services/format';
import { c, fs, r, type } from '../theme';
import { Icon, type IconName } from './Icon';

/** The dashed box that opens the phone's file picker, with the chosen file's name and size */
export function FilePick({
  label,
  empty,
  file,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  empty: string;
  file: { name: string; size: number } | null;
  icon?: IconName;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [st.pick, file && { borderColor: c.ink }, pressed && { backgroundColor: c.hover }]}
    >
      <View style={st.label}>
        {icon && <Icon name={icon} size={15} color={c.text} />}
        <Text style={st.pickBtn}>{label}</Text>
      </View>
      <Text style={st.pickName} numberOfLines={1}>
        {file ? `${file.name} · ${fmtBytes(file.size)}` : empty}
      </Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  pick: {
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.lineStrong,
    borderRadius: r,
    paddingHorizontal: 12,
    backgroundColor: c.subtle,
  },
  label: { maxWidth: '55%', flexDirection: 'row', alignItems: 'center', gap: 5 },
  pickBtn: { flexShrink: 1, fontSize: fs.sm, color: c.ink, ...type(600) },
  pickName: { flex: 1, fontSize: fs.sm, color: c.muted, ...type(400) },
});
