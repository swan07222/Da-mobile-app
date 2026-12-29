import { ActivityIndicator, Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';
import { c, ctlH, fs, r, type } from '../theme';
import { Icon, type IconName } from './Icon';

type BtnKind = 'primary' | 'ghost' | 'danger' | 'ink' | 'link';
/** .site-btn / .og-dl: is-primary filled black, ghost white with a grey line, danger red words, ink filled black too (a second main
 * step, or the answer chosen), link plain */
export function Button({
  title,
  onPress,
  busy,
  kind = 'primary',
  small,
  disabled,
  style,
  icon,
}: {
  title: string;
  onPress: () => void;
  busy?: boolean;
  kind?: BtnKind;
  small?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  icon?: IconName;
}) {
  const off = disabled || busy;
  const k = BTN[kind];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        small && s.btnSmall,
        k.box,
        pressed && k.pressed,
        disabled && !busy && { opacity: 0.55 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'ink' ? c.onInk : kind === 'primary' ? c.actInk : c.ink} size="small" />
      ) : (
        <View style={s.btnRow}>
          {icon && icon !== 'arrow' && (
            <Icon name={icon} size={small ? 15 : 17} color={(k.text.color as string) || c.ink} />
          )}
          <Text style={[s.btnText, small && { fontSize: fs.sm }, k.text]}>{title}</Text>
          {icon === 'arrow' && <Icon name={icon} size={19} color={(k.text.color as string) || c.ink} />}
        </View>
      )}
    </Pressable>
  );
}
const BTN: Record<BtnKind, { box: ViewStyle; pressed: ViewStyle; text: TextStyle }> = {
  primary: {
    box: { backgroundColor: c.act, borderColor: c.act },
    pressed: { backgroundColor: c.actHover, borderColor: c.actHover },
    text: { color: c.actInk },
  },
  ghost: {
    box: { backgroundColor: c.surface, borderColor: c.lineStrong },
    pressed: { backgroundColor: c.hover },
    text: { color: c.text2 },
  },
  danger: {
    box: { backgroundColor: c.surface, borderColor: c.badLine },
    pressed: { backgroundColor: c.badSoft },
    text: { color: c.bad },
  },
  ink: {
    box: { backgroundColor: c.ink, borderColor: c.ink },
    pressed: { backgroundColor: c.text2 },
    text: { color: c.onInk },
  },
  link: {
    box: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 4 },
    pressed: { opacity: 0.6 },
    text: { color: c.ink, textDecorationLine: 'underline' },
  },
};

const s = StyleSheet.create({
  btn: {
    maxWidth: '100%',
    minHeight: ctlH,
    borderWidth: 1,
    borderRadius: r,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  btnSmall: { minHeight: 44, paddingHorizontal: 12 },
  btnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  btnText: { flexShrink: 1, fontSize: fs.md, textAlign: 'center', ...type(700) },
});
