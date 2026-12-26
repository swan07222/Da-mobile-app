import { StyleSheet, Text, View } from 'react-native';
import { w } from '../../services/i18n';
import { c, fs, r, type } from '../theme';

/** How joining goes: verify the email, wait for an admin, set a password. current: the step this person is at */
export function JoinSteps({ current }: { current?: number }) {
  const steps = [
    w('page.auth.verifyYourEmailAndSubmit'),
    w('page.auth.waitForAnAdministratorTo'),
    w('page.auth.setYourPasswordAndOpen'),
  ];
  return (
    <View style={st.steps}>
      {steps.map((text, i) => {
        const done = current !== undefined && i < current;
        const active = current === undefined || i === current;
        return (
          <View key={text} style={st.step}>
            <Text
              style={[
                st.n,
                active && { backgroundColor: c.act, color: c.actInk },
                done && { backgroundColor: c.ink, color: c.onInk },
              ]}
            >
              {done ? '✓' : i + 1}
            </Text>
            <Text style={[st.text, i === current && type(700)]}>{text}</Text>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  steps: { gap: 8, marginBottom: 14 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  n: {
    minWidth: 24,
    minHeight: 24,
    lineHeight: 24,
    textAlign: 'center',
    backgroundColor: c.subtle,
    color: c.text,
    borderRadius: r,
    fontSize: fs.sm,
    overflow: 'hidden',
    ...type(800, true),
  },
  text: { flex: 1, fontSize: fs.sm, color: c.text2, ...type(400) },
});
