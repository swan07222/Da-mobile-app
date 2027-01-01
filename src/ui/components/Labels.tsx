// Small labels: a count, a status, the test and sample tags
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { badgeText } from '../../services/badges';
import { c, fs, type } from '../theme';

/**
 * A count that waits for the person (website .n-badge): the same red pill on tabs, lists, buttons and roles, whatever is open or
 * pressed. A plain total is written as text instead
 */
export function Badge({ n }: { n: number }) {
  if (!n) return null;
  return (
    <View style={s.badge}>
      <Text numberOfLines={1} allowFontScaling={false} style={s.badgeText}>
        {badgeText(n)}
      </Text>
    </View>
  );
}

export type Tone =
  'idle' | 'taken' | 'info' | 'warn' | 'ok' | 'bad' | 'pass' | 'act' | 'review' | 'mine' | 'other' | 'none' | 'closed';
const TONE: Record<Tone, { bg: string; line: string; fg: string; bold?: boolean }> = {
  idle: { bg: 'transparent', line: 'transparent', fg: c.muted },
  taken: { bg: c.workSoft, line: c.workLine, fg: c.text2 },
  info: { bg: c.brandSoft, line: c.brandLine, fg: c.ink },
  warn: { bg: c.warnSoft, line: c.warnLine, fg: c.warn },
  ok: { bg: c.okSoft, line: c.okLine, fg: c.ok },
  bad: { bg: c.badSoft, line: c.badLine, fg: c.bad },
  pass: { bg: c.ok, line: c.ok, fg: c.onInk, bold: true },
  act: { bg: c.act, line: c.act, fg: c.actInk },
  // in review, or waiting for somebody else: blue
  review: { bg: c.review, line: c.review, fg: c.actInk },
  mine: { bg: c.brandSoft, line: c.brandLine, fg: c.ink },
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

const s = StyleSheet.create({
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.red,
  },
  badgeText: { fontSize: 11, color: c.onInk, ...type(700, true) },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  pillText: { flexShrink: 1, fontSize: fs.xs, lineHeight: 18 },
});
