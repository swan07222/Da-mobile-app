import { Pressable, StyleSheet, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import { fmtTimeBj, leftText } from '../../../services/tasks/words';
import type { Mine } from '../../../services/tasks/workbench';
import { Icon } from '../../components';
import { c, fs, r as radius, type } from '../../theme';
import { SOON_MS } from './rowParts';

/**
 * What runs against me, in one card: my fixes and shots past full pay first, then the nearest clocks. Nothing to say: no card.
 * overdue: how many of my shots are past full pay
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
  const lines: { key: string; text: string; late: boolean; go?: () => void }[] = [];
  if (fixes > 0) lines.push({ key: 'fix', text: fixText, late: fixAt !== null && soon(fixAt), go: openFixes });
  if (overdue > 0) lines.push({ key: 'over', text: overdueText, late: true, go: showMine });
  if (halfPayAt !== null && halfPayAt > now)
    lines.push({ key: 'pay', text: w('page.org-work.myShotsFullPayAt', until(halfPayAt)), late: soon(halfPayAt) });
  if (releaseAt !== null)
    lines.push({ key: 'end', text: w('page.org-work.myShotsReleaseAt', until(releaseAt)), late: soon(releaseAt) });
  if (!lines.length) return null;
  return (
    <View style={[st.card, lines.some(x => x.late) && st.late]}>
      {lines.map(({ key, text, late, go }) => (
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
});
