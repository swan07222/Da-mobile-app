import { type ComponentRef, type Ref, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';
import { t } from '../../services/i18n';
import { c, fs, r, type } from '../theme';
import { Icon, type IconName } from './Icon';

/** The caret and the selected words of a field. iOS makes its own pale shade of the one colour it takes, for both */
export const typing = {
  cursorColor: c.blue,
  selectionColor: Platform.OS === 'ios' ? c.blue : c.select,
  selectionHandleColor: c.blue,
};

export type InputRef = ComponentRef<typeof TextInput>;
type InputProps = TextInputProps & { icon?: IconName; ref?: Ref<InputRef> };
export function Field({ label, hint, ...props }: InputProps & { label: string; hint?: string }) {
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={s.label}>{label}</Text>
      <Input accessibilityLabel={label} {...props} />
      {!!hint && <Text style={s.hint}>{hint}</Text>}
    </View>
  );
}

export function Input({ icon, secureTextEntry, onFocus, onBlur, style, ...props }: InputProps) {
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const field = (
    <TextInput
      {...typing}
      {...props}
      accessibilityLabel={props.accessibilityLabel || props.placeholder}
      placeholderTextColor={props.placeholderTextColor || c.faint}
      secureTextEntry={secureTextEntry && !visible}
      onFocus={e => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={e => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[s.input, props.multiline && s.area, focused && s.focus, !!(icon || secureTextEntry) && s.inner, style]}
    />
  );
  if (!icon && !secureTextEntry) return field;
  return (
    <View style={[s.field, focused && s.focus]}>
      {icon && <Icon name={icon} size={20} color={focused ? c.ink : c.muted} />}
      {field}
      {secureTextEntry && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? t.hidePassword : t.showPassword}
          onPress={() => setVisible(v => !v)}
          style={s.eye}
        >
          <Icon name={visible ? 'hidden' : 'eye'} color={c.muted} />
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontSize: fs.sm, color: c.text2, marginBottom: 6, ...type(600) },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: c.lineStrong,
    borderRadius: r,
    paddingHorizontal: 12,
    fontSize: fs.md,
    color: c.text,
    backgroundColor: c.surface,
    ...type(400),
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.lineStrong,
    borderRadius: r,
    paddingLeft: 14,
  },
  focus: { borderColor: c.blue, backgroundColor: c.fresh },
  inner: { flex: 1, minWidth: 0, backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 10, minHeight: 48 },
  eye: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  area: { minHeight: 96, paddingTop: 10, paddingBottom: 10, textAlignVertical: 'top' },
  hint: { fontSize: fs.xs, color: c.muted, marginTop: 4, ...type(400) },
});
