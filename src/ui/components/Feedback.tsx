// What a screen says about its own state: loading, nothing here, a result line, how far along

import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { t } from '../../services/i18n';
import { connected } from '../../services/online';
import { c, dark, fs, r, type } from '../theme';
import { Button } from './Button';
import { CompanyLogo } from './CompanyLogo';
import { Icon } from './Icon';
import { useMotion } from './Motion';

const SLIDE = Easing.inOut(Easing.quad);
const SPIN = Easing.bezier(0.55, 0.15, 0.45, 0.85);

/** 0 to 1 again and again, still when the phone asks for less motion. easing: a constant, or every render starts it again */
function useLoop(duration: number, easing: (n: number) => number) {
  const enabled = useMotion();
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!enabled) return;
    const run = Animated.loop(
      Animated.timing(value, { toValue: 1, duration, easing, isInteraction: false, useNativeDriver: true }),
    );
    run.start();
    return () => run.stop();
  }, [value, enabled, duration, easing]);
  return { value, enabled };
}

/** Match the native splash logo and background while fonts and the saved session load. */
export function Launch() {
  const { value: position, enabled } = useLoop(1250, SLIDE);
  return (
    <View style={s.launch} accessibilityRole="progressbar" accessibilityLabel={t.loading}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <CompanyLogo mark style={{ width: 88, height: 88 }} />
      <View style={s.signature}>
        <Text style={s.product}>{t.appName}</Text>
        <View style={s.track}>
          <Animated.View
            style={{
              width: 40,
              height: 4,
              backgroundColor: c.blue,
              transform: [
                { translateX: enabled ? position.interpolate({ inputRange: [0, 1], outputRange: [-40, 112] }) : 36 },
              ],
            }}
          />
        </View>
      </View>
    </View>
  );
}

/** The site's loader (.m3d-loader): the logo with an ink arc and a blue arc going round it */
function Loader({ size = 56 }: { size?: number }) {
  const { value: spin } = useLoop(1100, SPIN);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const inset = Math.round(size * 0.23);
  return (
    <View style={{ width: size, height: size }} accessibilityRole="progressbar" accessibilityLabel={t.loading}>
      <CompanyLogo
        mark
        style={{ position: 'absolute', left: inset, top: inset, width: size - inset * 2, height: size - inset * 2 }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: size / 2,
          borderWidth: size > 40 ? 3 : 2,
          borderColor: 'transparent',
          borderTopColor: c.ink,
          borderBottomColor: c.blue,
          transform: [{ rotate }],
        }}
      />
    </View>
  );
}

/** Nothing here (a bordered panel), loading (the loader) or an error with Try again */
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
      {!plain && (
        <View style={s.symbol}>
          <Icon name={action === t.retry ? 'retry' : 'inbox'} size={24} color={c.ink} />
        </View>
      )}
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
 * A load failed and the screen keeps what it shows: unreachable, that it is what the phone saved last. With no network at all
 * the bar at the bottom says that already (App.tsx)
 */
export const Stale = ({ error }: { error: string }) =>
  error === t.network && !connected() ? null : <Flash kind="warn" text={error === t.network ? t.savedCopy : error} />;

/** A progress bar (.og-progress / .wk-live-bar) */
export function Progress({ pct, warn }: { pct: number; warn?: boolean }) {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(Math.min(100, Math.max(0, pct))) }}
      style={s.bar}
    >
      <View
        style={{
          width: `${Math.max(0, Math.min(100, pct))}%`,
          height: '100%',
          backgroundColor: warn ? c.warn : c.blue,
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  launch: { flex: 1, backgroundColor: dark ? c.bg : c.surface, alignItems: 'center', justifyContent: 'center' },
  signature: { position: 'absolute', top: '50%', marginTop: 50, alignItems: 'center', gap: 20 },
  track: { height: 4, width: 112, backgroundColor: c.hover, overflow: 'hidden', borderRadius: 2 },
  product: { fontSize: fs.lg, fontWeight: '800', letterSpacing: -0.7, color: c.ink },
  symbol: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: c.bg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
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
  emptyTitle: { fontSize: fs.md, color: c.text, marginBottom: 8, textAlign: 'center', ...type(600) },
  muted: { fontSize: fs.sm, color: c.muted, lineHeight: 20, ...type(400) },
  flash: { borderWidth: 1, borderRadius: r, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 12 },
  flashText: { fontSize: fs.sm, lineHeight: 20, ...type(400) },
  detail: { fontSize: fs.xs, color: c.muted, marginTop: 6, lineHeight: 17, ...type(400) },
  bar: { height: 6, borderRadius: r, backgroundColor: c.hover, overflow: 'hidden' },
});
