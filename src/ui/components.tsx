// Shared native controls for account, messaging and work screens.
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { c, ctlH, fs, r, title as titleType, tone, type } from './theme';
import { showNativeMenu } from '../services/platform/menu';
import type { MenuItem, MenuRequest as MenuReq } from '../services/platform/menuTypes';
import { t } from '../services/i18n';
import { Icon, type IconName } from './icons';

export { c as color };

// ---- a menu of actions. Android's dialogs show at most three buttons (a fourth is dropped without a word), so menus are an
// action sheet: the system one on iPhone, a sheet of our own on Android (MenuHost, mounted once in App).
export type { MenuItem } from '../services/platform/menuTypes';
let showMenu: ((m: MenuReq | null) => void) | null = null;

/** Offers items to choose from; Cancel (or a tap outside, or Back) closes it without doing anything */
export function menu(title: string, message: string | undefined, items: MenuItem[], cancel: string) {
  if (!items.length) return;
  const request = { title, message, items, cancel };
  if (!showNativeMenu(request)) showMenu?.(request);
}

/** Android's menu sheet (see menu) */
export function MenuHost() {
  const [m, setM] = useState<MenuReq | null>(null);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    showMenu = setM;
    return () => {
      showMenu = null;
    };
  }, []);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);
  const close = () => setM(null);
  return (
    <Modal
      visible={!!m}
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={s.sheetBack}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
        <View style={[s.sheet, { paddingBottom: 8 + insets.bottom, maxHeight: '85%' }]}>
          <View style={s.handle} />
          <ScrollView style={{ flexGrow: 0 }} bounces={false} keyboardShouldPersistTaps="handled">
            {!!m?.title && (
              <Text style={s.sheetTitle} numberOfLines={2}>
                {m.title}
              </Text>
            )}
            {!!m?.message && (
              <Text style={s.sheetMsg} numberOfLines={3}>
                {m.message}
              </Text>
            )}
            {m?.items.map(x => (
              <Pressable
                key={x.text}
                accessibilityRole="button"
                onPress={() => {
                  close();
                  pending.current = setTimeout(x.onPress, 50);
                }}
                style={({ pressed }) => [s.sheetItem, pressed && { backgroundColor: c.hover }]}
              >
                <Text style={[s.sheetText, x.destructive && { color: c.bad }]}>{x.text}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            onPress={close}
            style={({ pressed }) => [s.sheetItem, s.sheetCancel, pressed && { backgroundColor: c.hover }]}
          >
            <Text style={[s.sheetText, { color: c.muted }]}>{m?.cancel}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Keeps a screen's fields above the keyboard on both platforms. Android draws the app edge to edge, so the window is no
 * longer made smaller for the keyboard (adjustResize): the screen itself makes room, as on iPhone.
 * offset: how far the screen starts below the top of the phone's screen (the header's height, for a stack screen).
 */
export function KeyboardScreen({
  children,
  offset = 0,
  style,
}: {
  children: React.ReactNode;
  offset?: number;
  style?: ViewStyle;
}) {
  return (
    <KeyboardAvoidingView style={[{ flex: 1 }, style]} behavior="padding" keyboardVerticalOffset={offset}>
      {children}
    </KeyboardAvoidingView>
  );
}

type BtnKind = 'primary' | 'ghost' | 'danger' | 'ink' | 'link';
/** .site-btn / .og-dl: is-primary yellow, ghost white with a grey line, danger red words, ink filled black, link plain */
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
        off && { opacity: 0.55 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'ink' ? c.onInk : c.ink} size="small" />
      ) : (
        <View style={s.btnRow}>
          {icon && <Icon name={icon} size={small ? 15 : 17} color={(k.text.color as string) || c.ink} />}
          <Text style={[s.btnText, small && { fontSize: fs.sm }, k.text]}>{title}</Text>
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

type InputProps = TextInputProps & { icon?: IconName };
export function Field({ label, hint, ...props }: InputProps & { label: string; hint?: string }) {
  return (
    <View style={{ marginBottom: 18 }}>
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

/** The site's loader (.m3d-loader): the logo with an ink arc and a yellow arc going round it */
export function Loader({ size = 56 }: { size?: number }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 1100,
        easing: Easing.bezier(0.55, 0.15, 0.45, 0.85),
        useNativeDriver: true,
      }),
    );
    a.start();
    return () => a.stop();
  }, [spin]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const inset = Math.round(size * 0.23);
  return (
    <View style={{ width: size, height: size }} accessibilityRole="progressbar">
      <Image
        source={require('../../assets/logo.png')}
        style={{ position: 'absolute', left: inset, top: inset, width: size - inset * 2, height: size - inset * 2 }}
        resizeMode="contain"
      />
      <Animated.View
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: size / 2,
          borderWidth: size > 40 ? 3 : 2,
          borderColor: 'transparent',
          borderTopColor: c.ink,
          borderBottomColor: c.act,
          transform: [{ rotate }],
        }}
      />
    </View>
  );
}

/** Nothing here (.og-empty: a dashed box), loading (the loader) or an error with Try again */
export function Empty({
  text,
  title,
  busy,
  action,
  onAction,
  plain,
}: {
  text?: string;
  title?: string;
  busy?: boolean;
  action?: string;
  onAction?: () => void;
  plain?: boolean;
}) {
  if (busy)
    return (
      <View style={s.center}>
        <Loader />
        {!!text && <Text style={[s.muted, { marginTop: 12 }]}>{text}</Text>}
      </View>
    );
  return (
    <View style={plain ? s.emptyPlain : s.empty}>
      {!!title && <Text style={s.emptyTitle}>{title}</Text>}
      {!!text && <Text style={[s.muted, { textAlign: 'center' }]}>{text}</Text>}
      {!!action && onAction && (
        <Button title={action} kind="ghost" small onPress={onAction} style={{ marginTop: 14, alignSelf: 'center' }} />
      )}
    </View>
  );
}

/** A result line (.flash): plain with a grey line when done, red when refused; warn: the amber one */
export function Flash({ text, kind = 'ok', detail }: { text: string; kind?: 'ok' | 'bad' | 'warn'; detail?: string }) {
  if (!text) return null;
  const k =
    kind === 'bad'
      ? { borderColor: c.badLine, backgroundColor: c.badSoft, color: c.bad }
      : kind === 'warn'
        ? { borderColor: c.warnLine, backgroundColor: c.warnSoft, color: c.warn }
        : { borderColor: c.ink, backgroundColor: c.surface, color: c.text };
  return (
    <View
      style={[
        s.flash,
        { borderColor: k.borderColor, backgroundColor: k.backgroundColor },
        kind === 'ok' && { borderLeftWidth: 3 },
      ]}
      accessibilityRole="alert"
    >
      <Text selectable style={[s.flashText, { color: k.color }]}>
        {text}
      </Text>
      {!!detail && (
        <Text selectable style={s.detail}>
          {detail}
        </Text>
      )}
    </View>
  );
}

/**
 * A count. act: yellow with ink (.acct-badge, .ch-unread: unread messages, notices); grey (.sb-badge: menu counts);
 * hot: red with white (.sb-badge.is-hot: waiting for this person)
 */
export function Badge({ n, kind = 'act' }: { n: number | string; kind?: 'act' | 'grey' | 'hot' | 'ink' }) {
  if (!n) return null;
  const bg = kind === 'act' ? c.act : kind === 'hot' ? c.red : kind === 'ink' ? c.ink : c.hover;
  const fg = kind === 'act' ? c.actInk : kind === 'grey' ? c.text : c.onInk;
  return (
    <View style={[s.badge, { backgroundColor: bg }]}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        maxFontSizeMultiplier={1.15}
        style={[s.badgeText, { color: fg }]}
      >
        {typeof n === 'number' && n > 99 ? '99+' : n}
      </Text>
    </View>
  );
}

export type Tone =
  'idle' | 'taken' | 'info' | 'warn' | 'ok' | 'bad' | 'pass' | 'act' | 'mine' | 'other' | 'none' | 'closed';
const TONE: Record<Tone, { bg: string; line: string; fg: string; bold?: boolean }> = {
  idle: { bg: 'transparent', line: 'transparent', fg: c.muted },
  taken: { bg: c.workSoft, line: c.workLine, fg: c.text2 },
  info: { bg: c.brandSoft, line: c.brandLine, fg: c.ink },
  warn: { bg: c.warnSoft, line: c.warnLine, fg: c.warn },
  ok: { bg: c.okSoft, line: c.okLine, fg: c.ink },
  bad: { bg: c.badSoft, line: c.badLine, fg: c.bad },
  pass: { bg: c.ink, line: c.ink, fg: c.onInk, bold: true },
  act: { bg: c.act, line: c.act, fg: c.actInk },
  mine: { bg: c.okSoft, line: c.okLine, fg: c.ink },
  other: { bg: c.brandSoft, line: c.brandLine, fg: c.ink },
  none: { bg: c.surface, line: c.lineStrong, fg: c.muted },
  closed: { bg: c.subtle, line: c.line, fg: c.muted },
};
/** Compact status label */
export function Pill({ text, tone: k = 'info', style }: { text: string; tone?: Tone; style?: ViewStyle }) {
  const t = TONE[k];
  return (
    <View
      style={[
        s.pill,
        { backgroundColor: t.bg, borderColor: t.line },
        k === 'idle' && { paddingHorizontal: 0 },
        k === 'none' && { borderStyle: 'dashed' },
        style,
      ]}
    >
      <Text
        style={[s.pillText, { color: t.fg }, (t.bold || k !== 'idle') && type(600), k === 'idle' && type(400)]}
        numberOfLines={1}
      >
        {text}
      </Text>
    </View>
  );
}
/** The test and sample tags (.test-tag, .test-tag.is-sample) */
export function Tag({ text, sample }: { text: string; sample?: boolean }) {
  return (
    <View
      style={[
        s.pill,
        { backgroundColor: sample ? c.sampleBg : c.testBg, borderColor: sample ? c.sampleLine : c.testLine },
      ]}
    >
      <Text style={[s.pillText, type(700), { color: sample ? c.sampleText : c.testText }]}>{text}</Text>
    </View>
  );
}

/** A person: their photo, else their initials on their own colour (chat Face); ink for the signed-in person (.acct-av) */
export function Avatar({
  id,
  name,
  initials,
  photo,
  size = 40,
  ink,
  online,
}: {
  id?: string;
  name: string;
  initials?: string;
  photo?: string;
  size?: number;
  ink?: boolean;
  online?: boolean;
}) {
  const [brokenPhoto, setBrokenPhoto] = useState<string>();
  const letters = (initials || (name || '?').trim().slice(0, /[㐀-鿿]/.test(name) ? 1 : 2)).toUpperCase();
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          backgroundColor: ink ? c.ink : tone(id || name || '?'),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {photo && brokenPhoto !== photo ? (
          <Image source={{ uri: photo }} onError={() => setBrokenPhoto(photo)} style={{ width: size, height: size }} />
        ) : (
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[{ color: c.onInk, fontSize: Math.round(size * 0.36) }, type(600)]}
          >
            {letters}
          </Text>
        )}
      </View>
      {online && <View style={[s.online, { right: 0, bottom: 0 }]} />}
    </View>
  );
}

/** Filter chips (.nt-chip): a 1px line; the chosen one ink with white words */
export function Chips<K extends string>({
  items,
  value,
  onChange,
  style,
}: {
  items: { key: K; label: string; n?: number }[];
  value: K;
  onChange: (k: K) => void;
  style?: ViewStyle;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[{ gap: 6, paddingHorizontal: 16, paddingVertical: 10 }, style]}
      style={{ flexGrow: 0 }}
    >
      {items.map(x => {
        const on = x.key === value;
        return (
          <Pressable
            key={x.key}
            onPress={() => onChange(x.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [s.chip, on && s.chipOn, pressed && !on && { backgroundColor: c.hover }]}
          >
            <Text style={[s.chipText, on && { color: c.onInk }]}>
              {x.label}
              {x.n ? ` ${x.n}` : ''}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * Section tabs (.wk-tab / .sec-tab): the words with a count; the open one ink with an ink line under it and an ink count;
 * alert: red (Needs fix with shots in it)
 */
export function Tabs<K extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: K; label: string; n?: number; alert?: boolean }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const bar = useRef<ScrollViewInstance>(null);
  const positions = useRef(new Map<K, number>());
  const reveal = () =>
    bar.current?.scrollTo({ x: Math.max(0, (positions.current.get(value) || 0) - 24), animated: false });
  useEffect(reveal, [value]);
  return (
    <View style={s.tabsWrap}>
      <ScrollView
        ref={bar}
        onContentSizeChange={reveal}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 8 }}
      >
        {items.map(x => {
          const on = x.key === value;
          return (
            <Pressable
              key={x.key}
              onLayout={e => {
                positions.current.set(x.key, e.nativeEvent.layout.x);
                if (on) reveal();
              }}
              onPress={() => onChange(x.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[s.tab, on && s.tabOn]}
            >
              <Text style={[s.tabText, on && { color: c.ink }, x.alert && !on && { color: c.bad }]}>{x.label}</Text>
              {x.n !== undefined && (
                <View style={[s.count, on && { backgroundColor: c.ink }, x.alert && { backgroundColor: c.red }]}>
                  <Text style={[s.countText, (on || x.alert) && { color: c.onInk }]}>{x.n}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** A page's title and lead line (.og-h1 / .ac-h1 and .ac-lead) */
export function PageHead({ title, lead, right }: { title: string; lead?: string; right?: React.ReactNode }) {
  return (
    <View style={s.head}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={[s.h1, titleType]} numberOfLines={2}>
          {title}
        </Text>
        {right}
      </View>
      {!!lead && <Text style={s.lead}>{lead}</Text>}
    </View>
  );
}

/** A white box with a 1px line (.br-card, .nb-item, .dl-card) */
export function Card({ children, style, accent }: { children: React.ReactNode; style?: ViewStyle; accent?: string }) {
  return (
    <View style={[s.card, accent ? { borderLeftWidth: 3, borderLeftColor: accent } : null, style]}>{children}</View>
  );
}

/** A section heading inside a card (.br-section-head): the title and a small grey note */
export function SectionHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={s.secHead}>
      <Text style={s.secTitle}>{title}</Text>
      {!!sub && <Text style={s.secSub}>{sub}</Text>}
    </View>
  );
}

/** A progress bar (.og-progress / .wk-live-bar) */
export function Progress({ pct, warn }: { pct: number; warn?: boolean }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(Math.min(100, Math.max(0, pct))) }}
      style={s.bar}
    >
      <View
        style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: '100%', backgroundColor: warn ? c.warn : c.ink }}
      />
    </View>
  );
}

export const text = StyleSheet.create({
  body: { fontSize: fs.base, color: c.text, lineHeight: 21, ...type(400) },
  strong: { fontSize: fs.base, color: c.text, ...type(600) },
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  muted: { fontSize: fs.sm, color: c.muted, lineHeight: 19, ...type(400) },
});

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
  btnText: { flexShrink: 1, fontSize: fs.md, textAlign: 'center', ...type(600) },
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
  focus: { borderColor: c.ink, backgroundColor: '#fffdf5' },
  inner: { flex: 1, minWidth: 0, backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 10, minHeight: 50 },
  eye: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  area: { minHeight: 96, paddingTop: 10, paddingBottom: 10, textAlignVertical: 'top' },
  hint: { fontSize: fs.xs, color: c.muted, marginTop: 4, ...type(400) },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  empty: {
    margin: 16,
    paddingVertical: 40,
    paddingHorizontal: 24,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
    alignItems: 'center',
  },
  emptyPlain: { padding: 24, alignItems: 'center' },
  emptyTitle: { fontSize: 17, color: c.text, marginBottom: 8, textAlign: 'center', ...type(600) },
  muted: { fontSize: 13.5, color: c.muted, lineHeight: 20, ...type(400) },
  flash: { borderWidth: 1, borderRadius: r, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 12 },
  flashText: { fontSize: fs.sm, lineHeight: 20, ...type(400) },
  detail: { fontSize: fs.xs, color: c.muted, marginTop: 6, lineHeight: 17, ...type(400) },
  badge: {
    minWidth: 19,
    minHeight: 19,
    borderRadius: 12,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, ...type(700, true) },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  pillText: { flexShrink: 1, fontSize: fs.xs, lineHeight: 18 },
  online: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: c.online,
    borderWidth: 2,
    borderColor: c.surface,
  },
  chip: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: c.ink, borderColor: c.ink },
  chipText: { fontSize: fs.sm, color: c.text2, ...type(600) },
  tabsWrap: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 46,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabOn: { borderBottomColor: c.ink },
  tabText: { fontSize: fs.base, color: c.muted, ...type(600) },
  count: {
    minWidth: 20,
    minHeight: 20,
    paddingHorizontal: 6,
    borderRadius: r,
    backgroundColor: c.hover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: fs.xs, color: c.text2, ...type(600, true) },
  head: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 12 },
  h1: { flexShrink: 1, fontSize: fs.xl - 2, lineHeight: 32, color: c.text },
  lead: { fontSize: fs.sm, color: c.muted, marginTop: 6, lineHeight: 19, ...type(400) },
  card: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  secHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: 8,
    paddingBottom: 10,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  secTitle: { fontSize: fs.md, color: c.text, ...type(700) },
  secSub: { fontSize: fs.xs, color: c.muted, ...type(400) },
  bar: { height: 6, borderRadius: r, backgroundColor: c.hover, overflow: 'hidden' },
  sheetBack: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(10,10,10,0.45)' },
  handle: { alignSelf: 'center', width: 36, height: 4, backgroundColor: c.line, borderRadius: 2, marginVertical: 6 },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingTop: 8,
  },
  sheetTitle: { fontSize: fs.base, color: c.text, paddingHorizontal: 20, paddingTop: 8, ...type(700) },
  sheetMsg: { fontSize: fs.sm, color: c.muted, paddingHorizontal: 20, paddingTop: 4, lineHeight: 19, ...type(400) },
  sheetItem: {
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: c.subtle,
  },
  sheetCancel: { borderBottomWidth: 0, marginTop: 4, borderTopWidth: 1, borderTopColor: c.line },
  sheetText: { fontSize: fs.md, color: c.text, ...type(500) },
});
