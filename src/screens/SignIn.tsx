// Sign in and join, inside the app, in the look of the website's /login and /join (pages/auth.tsx, auth.css: the two tabs
// Sign in / Apply as a tasker, the square card, the site's words): platform address (once), then email and password, or a code sent to the email address;
// the authenticator code when the account has two-step sign-in on. Joining asks for name and email, checks the address with a
// code, and signs in to an account that waits for an admin (App shows the waiting screen).
import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Account, ApiError, codeResend, codeStart, codeVerify, joinStart, probe, signIn, SignInResult, twoFactor } from '../api';
import { builtInSite, cleanSite, currentSite, saveSite } from '../config';
import { t, w } from '../i18n';
import { c, fs, r as radius, title as titleType, type } from '../theme';
import { Button, Field, Flash } from '../ui';

type Mode = 'password' | 'code' | 'join';

export default function SignIn({ onSignedIn }: { onSignedIn: (a: Account) => void }) {
  const [mode, setMode] = useState<Mode>('password');
  const [site, setSite] = useState(currentSite());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  // the code step (email code sign-in and join): the token the next step sends back, and where the code went
  const [verify, setVerify] = useState<{ token: string; sentTo: string } | null>(null);
  const [mailCode, setMailCode] = useState('');
  const [pending, setPending] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const explain = (e: unknown) => {
    if (e instanceof ApiError) {
      if (e.status === 0) return t.network;
      if (e.message && e.message !== e.code) return e.message;
      if (e.status === 401 || e.status === 400) return t.wrong;
      return t.network;
    }
    return t.network;
  };

  /** The platform address: kept, and checked once when it changes */
  async function siteReady(): Promise<boolean> {
    const clean = cleanSite(site);
    if (!clean) { setError(t.badServer); return false; }
    if (clean !== currentSite()) {
      await saveSite(clean);
      if (!(await probe())) { setError(t.badServer); return false; }
    }
    return true;
  }

  async function run(step: () => Promise<void>) {
    setError('');
    setInfo('');
    setBusy(true);
    try { await step(); } catch (e) {
      setError(explain(e));
      // the step's token ran out or the account changed: start again
      if (e instanceof ApiError && (e.code === 'changed' || e.code === 'signin-expired')) { setVerify(null); setPending(''); }
    }
    setBusy(false);
  }

  const done = (out: SignInResult) => {
    if ('pendingToken' in out) setPending(out.pendingToken);
    else onSignedIn(out.account);
  };

  const go = () => run(async () => {
    if (!(await siteReady())) return;
    if (mode === 'password') return done(await signIn(email.trim(), password));
    const out = mode === 'join' ? await joinStart(name.trim(), email.trim(), note.trim()) : await codeStart(email.trim());
    setVerify({ token: out.verifyToken, sentTo: out.sentTo });
    setMailCode('');
  });
  const checkMailCode = () => run(async () => { done(await codeVerify(verify!.token, mailCode.trim())); });
  const resend = () => run(async () => {
    const out = await codeResend(verify!.token);
    setVerify({ token: out.verifyToken, sentTo: out.sentTo });
    setInfo(t.resent);
  });
  const checkTwoFactor = () => run(async () => { onSignedIn(await twoFactor(pending, code.trim())); });

  const switchTo = (m: Mode) => { setMode(m); setError(''); setInfo(''); setVerify(null); };
  const back = () => { setPending(''); setCode(''); setVerify(null); setMailCode(''); setError(''); setInfo(''); };

  let body: React.ReactNode;
  const serverField = builtInSite() ? null : (
    <Field label={t.server} placeholder={t.serverHint} value={site} onChangeText={setSite} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
  );
  const messages = <>{!!info && <Flash text={info} />}{!!error && <Flash kind="bad" text={error} />}</>;
  if (pending) {
    body = (
      <>
        <Text style={[st.h1, titleType]}>{t.twoFactorTitle}</Text>
        {messages}
        <Field label={t.code} placeholder={t.codeHint} value={code} onChangeText={setCode} autoFocus
          keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={20} onSubmitEditing={checkTwoFactor} />
        <Button title={t.verify} onPress={checkTwoFactor} busy={busy} />
        <Text style={st.note}><Text style={st.link} onPress={back}>{t.back}</Text></Text>
      </>
    );
  } else if (verify) {
    body = (
      <>
        <Text style={[st.h1, titleType]}>{w('page.auth.enterYourCode')}</Text>
        <Text style={st.sub}>{w('page.auth.weSentA6Digit')}<Text style={type(700)}>{verify.sentTo}</Text>{w('page.auth.itWorksFor10Minutes')} {w('page.auth.checkYourSpamFolderToo')}</Text>
        {messages}
        <Field label={w('page.auth.code')} placeholder={w('page.auth.enterThe6DigitCode')} value={mailCode} onChangeText={setMailCode} autoFocus keyboardType="number-pad"
          textContentType="oneTimeCode" autoComplete="one-time-code" maxLength={20} onSubmitEditing={checkMailCode} />
        <Button title={mode === 'join' ? w('page.auth.verifyAndSendRequest') : w('page.auth.signIn')} onPress={checkMailCode} busy={busy} />
        <Text style={st.note}>
          <Text style={st.link} onPress={resend}>{w('page.auth.resendCode')}</Text>{'      '}
          <Text style={st.link} onPress={back}>{w('page.auth.changeEmail')}</Text>
        </Text>
      </>
    );
  } else if (mode === 'join') {
    body = (
      <>
        <Text style={[st.h1, titleType]}>{w('page.auth.applyAsATasker')}</Text>
        <View style={st.steps}>
          {[w('page.auth.verifyYourEmailAndSubmit'), w('page.auth.waitForAnAdministratorTo'), w('page.auth.setYourPasswordAndOpen')].map((x, i) => (
            <View key={i} style={st.step}><Text style={st.stepN}>{i + 1}</Text><Text style={st.stepText}>{x}</Text></View>
          ))}
        </View>
        {messages}
        {serverField}
        <Field label={w('page.auth.yourName')} value={name} onChangeText={setName} textContentType="name" autoComplete="name" maxLength={60} />
        <Field label={w('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
        <Field label={w('page.auth.noteForTheAdminOptional')} placeholder={w('page.auth.eGWhatYoullWork')} value={note} onChangeText={setNote} maxLength={500} multiline />
        <Button title={w('page.auth.sendCode')} onPress={go} busy={busy} />
        <Text style={st.note}>{w('page.auth.alreadyHaveAnAccount')} <Text style={st.link} onPress={() => switchTo('password')}>{w('page.auth.signIn')}</Text></Text>
      </>
    );
  } else {
    body = (
      <>
        <Text style={[st.h1, titleType]}>{w('page.auth.signIn')}</Text>
        <Text style={st.sub}>{mode === 'password' ? w('page.auth.signInWithYourEmail') : w('page.auth.enterYourEmailAndWell')}</Text>
        {messages}
        {serverField}
        <Field label={mode === 'password' ? w('page.auth.emailOrAccountName') : w('common.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false}
          keyboardType="email-address" textContentType="username" autoComplete="email" onSubmitEditing={mode === 'code' ? go : undefined} />
        {mode === 'password' && <Field label={w('common.password')} value={password} onChangeText={setPassword} secureTextEntry maxLength={200}
          textContentType="password" autoComplete="password" onSubmitEditing={go} />}
        <Button title={mode === 'password' ? w('page.auth.signIn') : w('page.auth.sendCode')} onPress={go} busy={busy} />
        <Text style={st.note}>
          <Text style={st.link} onPress={() => switchTo(mode === 'password' ? 'code' : 'password')}>{mode === 'password' ? w('page.auth.signInWithAnEmail') : w('page.auth.signInWithEmailOr')}</Text>
        </Text>
        <Text style={st.note}>{w('page.auth.youStaySignedInFor')} {w('page.auth.forClientAccessContactYour')}</Text>
      </>
    );
  }

  const tabs = !pending && !verify && (
    <View style={st.tabs} accessibilityRole="tablist" accessibilityLabel={w('page.auth.signInOrJoin')}>
      {(['password', 'join'] as const).map((m) => {
        const on = m === 'join' ? mode === 'join' : mode !== 'join';
        return (
          <Pressable key={m} onPress={() => !on && switchTo(m)} style={[st.tab, on && st.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[st.tabText, on && st.tabTextOn]}>{m === 'join' ? w('page.auth.applyAsATasker') : w('page.auth.signIn')}</Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={st.wrap} keyboardShouldPersistTaps="handled">
          <Image source={require('../../assets/logo-wordmark.png')} style={st.logo} resizeMode="contain" accessibilityLabel={t.appName} />
          {tabs}
          <View style={st.card}>{body}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  logo: { width: 150, height: 44, alignSelf: 'center', marginBottom: 24 },
  tabs: { flexDirection: 'row', borderWidth: 1, borderColor: c.line, borderBottomWidth: 0, backgroundColor: c.subtle, borderTopLeftRadius: radius, borderTopRightRadius: radius },
  tab: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabOn: { backgroundColor: c.surface, borderBottomColor: c.act },
  tabText: { fontSize: fs.base, color: c.muted, ...type(600) },
  tabTextOn: { color: c.text, ...type(800) },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 20, gap: 4 },
  h1: { fontSize: 26, lineHeight: 32, color: c.text, marginBottom: 6 },
  sub: { fontSize: fs.base, color: c.muted, lineHeight: 21, marginBottom: 14, ...type(400) },
  note: { fontSize: fs.sm, color: c.muted, lineHeight: 20, marginTop: 14, ...type(400) },
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
  steps: { gap: 8, marginBottom: 16 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepN: { width: 24, height: 24, lineHeight: 24, textAlign: 'center', backgroundColor: c.act, color: c.text, borderRadius: radius, fontSize: fs.sm, ...type(800, true) },
  stepText: { flex: 1, fontSize: fs.sm, color: c.text2, ...type(400) },
});
