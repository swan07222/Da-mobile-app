// Small labels: a count, a status, the test and sample tags
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { c, fs, type } from '../theme';

/**
 * A count. act: black with white (.acct-badge, .ch-unread: unread messages, notices); grey (.sb-badge: menu counts);
 * hot: red with white (.sb-badge.is-hot: waiting for this person)
 */
export function Badge({ n, kind = 'act' }: { n: number | string; kind?: 'act' | 'grey' | 'hot' }) {
  if (!n) return null;
  const bg = kind === 'act' ? c.act : kind === 'hot' ? c.red : c.hover;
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
  'idle' | 'taken' | 'info' | 'warn' | 'ok' | 'bad' | 'pass' | 'act' | 'review' | 'mine' | 'other' | 'none' | 'closed';
const TONE: Record<Tone, { bg: string; line: string; fg: string; bold?: boolean }> = {
  idle: { bg: 'transparent', line: 'transparent', fg: c.muted },
  taken: { bg: c.workSoft, line: c.workLine, fg: c.text2 },
  info: { bg: c.brandSoft, line: c.brandLine, fg: c.ink },
  warn: { bg: c.warnSoft, line: c.warnLine, fg: c.warn },
  ok: { bg: c.okSoft, line: c.okLine, fg: c.ink },
  bad: { bg: c.badSoft, line: c.badLine, fg: c.bad },
  pass: { bg: c.ink, line: c.ink, fg: c.onInk, bold: true },
  act: { bg: c.act, line: c.act, fg: c.actInk },
  // in review, or waiting for somebody else: blue
  review: { bg: c.review, line: c.review, fg: c.actInk },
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

const s = StyleSheet.create({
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
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 1,
  },
  pillText: { flexShrink: 1, fontSize: fs.xs, lineHeight: 18 },
});
