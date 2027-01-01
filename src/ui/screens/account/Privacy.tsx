// What the app does with information (services/privacy.ts): asked for once on this phone, before anything is sent anywhere, and
// to read again from the profile.
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../../../services/i18n';
import { agree, JPUSH_POLICY, privacyText } from '../../../services/privacy';
import { Button, Flash, openLink, Tick } from '../../components';
import { CompanyLogo } from '../../components/CompanyLogo';
import { c, fs, title, type } from '../../theme';

function Notice() {
  return (
    <>
      <Text style={st.lead}>{privacyText.lead}</Text>
      {privacyText.parts.map(([name, text]) => (
        <View key={name} style={{ gap: 3 }}>
          <Text accessibilityRole="header" style={st.name}>
            {name}
          </Text>
          <Text style={st.text}>{text}</Text>
        </View>
      ))}
      <Text accessibilityRole="link" style={st.link} onPress={() => openLink(JPUSH_POLICY)}>
        {t.jpushPolicy}
      </Text>
    </>
  );
}

/** From the profile */
export function Privacy() {
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={st.page}>
      <Notice />
    </ScrollView>
  );
}

/** Before the first start: the app goes on after a yes. Error reports are a choice of their own, not made for the person */
export function AskConsent({ done }: { done: () => void }) {
  const [reports, setReports] = useState(false);
  const [refused, setRefused] = useState(false);
  function yes() {
    try {
      agree(reports);
    } catch {
      // the phone cannot keep it: asked again at the next start
    }
    done();
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView contentContainerStyle={st.page}>
        <CompanyLogo style={{ width: 122, height: 36 }} accessibilityLabel={t.appName} />
        <Text accessibilityRole="header" style={[st.h1, title]}>
          {privacyText.title}
        </Text>
        <Notice />
      </ScrollView>
      <View style={st.foot}>
        <Tick label={t.sendReports} on={reports} onChange={setReports} />
        {refused && <Flash kind="warn" text={t.disagreed} />}
        <Button title={t.agree} onPress={yes} />
        <Button kind="link" title={t.disagree} onPress={() => setRefused(true)} />
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  page: { padding: 20, gap: 14, paddingBottom: 32, width: '100%', maxWidth: 640, alignSelf: 'center' },
  h1: { fontSize: fs.xl, lineHeight: 34, color: c.text },
  lead: { fontSize: fs.base, lineHeight: 22, color: c.text2, ...type(400) },
  name: { fontSize: fs.base, lineHeight: 22, color: c.text, ...type(700) },
  text: { fontSize: fs.sm, lineHeight: 21, color: c.text2, ...type(400) },
  link: { fontSize: fs.sm, lineHeight: 24, color: c.ink, textDecorationLine: 'underline', ...type(600) },
  foot: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: c.line,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
});
