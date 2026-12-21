// A joined account waits for an admin (account.status 'pending'): this screen asks the platform again now and then
// (/api/v1/auth/me) and goes on by itself once the account is active
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type Account, me } from '../../services/api';
import { t, w } from '../../services/i18n';
import { c, fs, r as radius, title as titleType, type } from '../theme';
import { Avatar, Button, Flash } from '../components';

const EVERY_MS = 30000;

export default function Waiting({
  account,
  onChange,
  signOut,
}: {
  account: Account;
  onChange: (a: Account) => void;
  signOut: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const latest = useRef(onChange);
  latest.current = onChange;

  const check = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const a = await me();
      if (mounted.current && a.status !== account.status) latest.current(a);
    } catch {
      setError(t.network);
    }
    if (mounted.current) setBusy(false);
  }, [account.status]);

  useEffect(() => {
    mounted.current = true;
    const timer = setInterval(check, EVERY_MS);
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') check();
    });
    return () => {
      mounted.current = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [check]);

  const text =
    account.status === 'suspended' ? t.suspended : account.status === 'rejected' ? t.rejected : t.waitingText;
  const pending = account.status === 'pending';
  const steps = [
    w('page.auth.verifyYourEmailAndSubmit'),
    w('page.auth.waitForAnAdministratorTo'),
    w('page.auth.setYourPasswordAndOpen'),
  ];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={st.wrap}>
        <Image
          source={require('../../../assets/logo-wordmark.png')}
          style={st.logo}
          resizeMode="contain"
          accessibilityLabel={t.appName}
        />
        <View style={st.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <Avatar name={account.name} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={st.name}>{account.name}</Text>
              <Text style={st.mail}>{account.email}</Text>
            </View>
          </View>
          <Text style={[st.h1, titleType]}>{pending ? w('page.auth.waitForAnAdministratorTo') : t.appName}</Text>
          {pending && (
            <View style={st.steps}>
              {steps.map((x, i) => (
                <View key={x} style={st.step}>
                  <Text
                    style={[
                      st.stepN,
                      i === 1 && { backgroundColor: c.act },
                      i === 0 && { backgroundColor: c.ink, color: '#fff' },
                    ]}
                  >
                    {i === 0 ? '✓' : i + 1}
                  </Text>
                  <Text style={[st.stepText, i === 1 && type(700)]}>{x}</Text>
                </View>
              ))}
            </View>
          )}
          {pending ? <Text style={st.text}>{text}</Text> : <Flash kind="bad" text={text} />}
          {!!error && <Flash kind="bad" text={error} />}
          <Button title={t.checkAgain} kind="ghost" onPress={check} busy={busy} />
          <Button title={t.signOut} kind="link" onPress={signOut} style={{ marginTop: 8 }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, width: '100%', maxWidth: 488, alignSelf: 'center', justifyContent: 'center', padding: 20 },
  logo: { width: 150, height: 44, alignSelf: 'center', marginBottom: 24 },
  card: { backgroundColor: c.surface, borderRadius: radius, padding: 20, borderWidth: 1, borderColor: c.line },
  name: { fontSize: fs.md, color: c.text, ...type(700) },
  mail: { fontSize: fs.sm, color: c.muted, ...type(400, true) },
  h1: { fontSize: 24, lineHeight: 30, color: c.text, marginBottom: 12 },
  steps: { gap: 8, marginBottom: 14 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepN: {
    minWidth: 24,
    minHeight: 24,
    lineHeight: 24,
    textAlign: 'center',
    backgroundColor: c.subtle,
    color: c.text,
    borderRadius: radius,
    fontSize: fs.sm,
    overflow: 'hidden',
    ...type(800, true),
  },
  stepText: { flex: 1, fontSize: fs.sm, color: c.text2, ...type(400) },
  text: { fontSize: fs.base, color: c.text2, lineHeight: 21, marginBottom: 16, ...type(400) },
});
