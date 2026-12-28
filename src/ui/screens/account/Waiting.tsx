// A joined account waits for an admin (account.status 'pending'): this screen asks the platform again now and then
// (/api/v1/auth/me) and goes on by itself once the account is active
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { type Account, errorText, me } from '../../../services/api';
import { fmtTime } from '../../../services/format';
import { fill, t, w } from '../../../services/i18n';
import { Avatar, Button, Flash, JoinSteps } from '../../components';
import { CompanyLogo } from '../../components/CompanyLogo';
import { useAlive } from '../../hooks/useAlive';
import { c, fs, r as radius, title as titleType, type } from '../../theme';
import { askSignOut } from './askSignOut';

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
  /** What a press on the button found: nothing new is an answer too */
  const [answer, setAnswer] = useState('');
  const alive = useAlive();
  const latest = useRef(onChange);
  latest.current = onChange;

  const check = useCallback(
    async (asked = false) => {
      setBusy(true);
      setError('');
      try {
        const a = await me();
        if (!alive.current) return;
        if (a.status !== account.status) latest.current(a);
        else if (asked) setAnswer(fill(t.notYet, { time: fmtTime(Date.now()) }));
      } catch (e) {
        if (!alive.current) return;
        setAnswer('');
        setError(errorText(e, t.network, t.serverError));
      }
      if (alive.current) setBusy(false);
    },
    [account.status, alive],
  );

  useEffect(() => {
    const timer = setInterval(() => void check(), EVERY_MS);
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') void check();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [check]);

  const text =
    account.status === 'suspended' ? t.suspended : account.status === 'rejected' ? t.rejected : t.waitingText;
  const pending = account.status === 'pending';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={st.wrap}>
        <CompanyLogo style={st.logo} accessibilityLabel={t.appName} />
        <View style={st.card}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <Avatar name={account.name} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={st.name}>{account.name}</Text>
              <Text style={st.mail}>{account.email}</Text>
            </View>
          </View>
          <Text style={[st.h1, titleType]}>{pending ? w('page.auth.waitForAnAdministratorTo') : t.appName}</Text>
          {pending && <JoinSteps current={1} />}
          {pending ? <Text style={st.text}>{text}</Text> : <Flash kind="bad" text={text} />}
          {!!error && <Flash kind="bad" text={error} />}
          {!!answer && !error && <Flash text={answer} />}
          <Button title={t.checkAgain} icon="retry" onPress={() => void check(true)} busy={busy} />
          <Button title={t.signOut} kind="link" onPress={() => askSignOut(signOut, true)} style={{ marginTop: 8 }} />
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
  h1: { fontSize: 27, lineHeight: 33, color: c.text, marginBottom: 12 },
  text: { fontSize: fs.base, color: c.text2, lineHeight: 21, marginBottom: 16, ...type(400) },
});
