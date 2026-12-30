import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fill, t, w } from '../../../services/i18n';
import { fmtTimeBj, leftText } from '../../../services/tasks/words';
import type { Mine } from '../../../services/tasks/workbench';
import { Icon } from '../../components';
import { c, fs, r as radius, type } from '../../theme';
import { SOON_MS } from './rowParts';

/**
 * What runs against me, in one card. The nearest clock shows and the others are a tap away, so the shots are on the first
 * screen. Nothing to say: no card. overdue: how many of my shots are past full pay
 */
export function MyClocks({
  mine,
  overdue,
  now,
  openFixes,
  showMine,
}: {
  mine: Mine;
  overdue: number;
  now: number;
  openFixes: () => void;
  showMine: () => void;
}) {
  const { fixes, fixAt, halfPayAt, releaseAt } = mine;
  const [all, setAll] = useState(false);
  const soon = (at: number) => at - now < SOON_MS;
  const until = (at: number) => ({
    time: fmtTimeBj(at),
    left: at > now ? leftText(at - now) : w('page.org-work.myShotsNow'),
  });
  const fixText =
    fixAt === null
      ? w('page.org-work.myShotsFixesNoClock', { n: fixes })
      : w(fixAt > now ? 'page.org-work.myShotsFixes' : 'page.org-work.myShotsFixesPast', { n: fixes, ...until(fixAt) });
  // (the site's words end with "click to see")
  const overdueText = w('page.org-work.ofYourShotsWereTaken', { overdueCount: overdue }).replace(
    /^⚠\s*|\s*(?:（[^）]*）|\([^)]*\))$/g,
    '',
  );
  // at: when it runs out; what has no time of its own comes after what does
  const lines: { key: string; text: string; late: boolean; at: number; go?: () => void }[] = [];
  const last = Number.MAX_SAFE_INTEGER;
  if (fixes > 0)
    lines.push({ key: 'fix', text: fixText, late: fixAt !== null && soon(fixAt), at: fixAt ?? last, go: openFixes });
  if (overdue > 0) lines.push({ key: 'over', text: overdueText, late: true, at: last, go: showMine });
  if (halfPayAt !== null && halfPayAt > now) {
    const text = w('page.org-work.myShotsFullPayAt', until(halfPayAt));
    lines.push({ key: 'pay', text, late: soon(halfPayAt), at: halfPayAt });
  }
  if (releaseAt !== null) {
    const text = w('page.org-work.myShotsReleaseAt', until(releaseAt));
    lines.push({ key: 'end', text, late: soon(releaseAt), at: releaseAt });
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.at - b.at);
  const rest = lines.length - 1;
  return (
    <View style={[st.card, lines.some(x => x.late) && st.late]}>
      {(all ? lines : lines.slice(0, 1)).map(({ key, text, late, go }) => (
        <Pressable
          key={key}
          onPress={go}
          disabled={!go}
          accessibilityRole={go ? 'button' : 'text'}
          style={({ pressed }) => [st.line, !!go && st.tall, pressed && { opacity: 0.6 }]}
        >
          <Text style={[st.text, late && { color: c.bad, ...type(600) }]}>{text}</Text>
          {go && <Icon name="arrow" size={16} color={late ? c.bad : c.ink} />}
        </Pressable>
      ))}
      {rest > 0 && (
        <Pressable
          onPress={() => setAll(!all)}
          accessibilityRole="button"
          accessibilityState={{ expanded: all }}
          hitSlop={8}
          style={({ pressed }) => [st.line, pressed && { opacity: 0.6 }]}
        >
          <Text style={st.toggle}>{all ? t.showLess : fill(t.moreClocks, { n: rest })}</Text>
        </Pressable>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    borderRadius: radius,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
  },
  late: { borderColor: c.badLine, backgroundColor: c.badSoft },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  tall: { minHeight: 40 },
  text: { flex: 1, fontSize: fs.sm, lineHeight: 19, color: c.text2, ...type(400) },
  toggle: { fontSize: fs.sm, lineHeight: 19, color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
