import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import { fmtTimeBj, leftText } from '../../../services/tasks/words';
import type { Mine } from '../../../services/tasks/workbench';
import { c, fs, r as radius, type } from '../../theme';
import { SOON_MS } from './rowParts';

/** The clocks of my open shots: full pay, release and fixes. children: how many are open */
export function MyClocks({
  mine,
  now,
  openFixes,
  children,
}: {
  mine: Mine;
  now: number;
  openFixes: () => void;
  children: React.ReactNode;
}) {
  return (
    <View style={st.mine}>
      {children}
      {mine.halfPayAt !== null && mine.halfPayAt > now && (
        <MineLine
          late={mine.halfPayAt - now < SOON_MS}
          text={w('page.org-work.myShotsFullPayAt', {
            time: fmtTimeBj(mine.halfPayAt),
            left: leftText(mine.halfPayAt - now),
          })}
        />
      )}
      {mine.releaseAt !== null && (
        <MineLine
          late={mine.releaseAt - now < SOON_MS}
          text={w('page.org-work.myShotsReleaseAt', {
            time: fmtTimeBj(mine.releaseAt),
            left: mine.releaseAt > now ? leftText(mine.releaseAt - now) : w('page.org-work.myShotsNow'),
          })}
        />
      )}
      {mine.fixes > 0 && (
        <Pressable onPress={openFixes} hitSlop={8} accessibilityRole="link">
          <MineLine
            link
            late={mine.fixAt !== null && mine.fixAt - now < SOON_MS}
            text={
              mine.fixAt === null
                ? w('page.org-work.myShotsFixesNoClock', { n: mine.fixes })
                : mine.fixAt > now
                  ? w('page.org-work.myShotsFixes', {
                      n: mine.fixes,
                      time: fmtTimeBj(mine.fixAt),
                      left: leftText(mine.fixAt - now),
                    })
                  : w('page.org-work.myShotsFixesPast', { n: mine.fixes, time: fmtTimeBj(mine.fixAt) })
            }
          />
        </Pressable>
      )}
    </View>
  );
}

function MineLine({ text, late, link }: { text: string; late?: boolean; link?: boolean }) {
  return (
    <Text style={[st.mineLine, late && { color: c.red, ...type(600) }, link && { textDecorationLine: 'underline' }]}>
      {text}
    </Text>
  );
}

const st = StyleSheet.create({
  mine: {
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    borderRadius: radius,
    padding: 12,
    marginBottom: 12,
    gap: 4,
  },
  mineLine: { fontSize: fs.sm, color: c.text2, ...type(400) },
});
