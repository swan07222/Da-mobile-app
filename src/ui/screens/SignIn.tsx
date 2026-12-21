// Sign-in, email verification and tasker applications share a single responsive form.
import { FestivalBanner } from '../FestivalBanner';
import type React from 'react';
import { useRef, useState } from 'react';
import { Svg, Path } from 'react-native-svg';
import { Image, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  type Account,
  ApiError,
  codeResend,
  codeStart,
  codeVerify,
  joinStart,
  probe,
  signIn,
  type SignInResult,
  twoFactor,
} from '../../services/api';
import { builtInSite, cleanSite, currentSite, saveSite } from '../../services/config';
import { lang, t, w } from '../../services/i18n';
import { c, fs, r as radius, title as titleType, type } from '../theme';
import { Button, Field, Flash } from '../components';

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
  const lock = useRef(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const resetScroll = () => {
    Keyboard.dismiss();
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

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
    if (!clean) {
      setError(t.badServer);
      return false;
    }
    if (clean !== currentSite()) {
      if (!(await probe(clean))) {
        setError(t.badServer);
        return false;
      }
      await saveSite(clean);
    }
    return true;
  }

  async function run(step: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    resetScroll();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await step();
    } catch (e) {
      setError(explain(e));
      // the step's token ran out or the account changed: start again
      if (e instanceof ApiError && (e.code === 'changed' || e.code === 'signin-expired')) {
        setVerify(null);
        setPending('');
      }
    }
    lock.current = false;
    setBusy(false);
  }

  const done = (out: SignInResult) => {
    if ('pendingToken' in out) setPending(out.pendingToken);
    else onSignedIn(out.account);
  };

  const go = () =>
    run(async () => {
      if (!email.trim() || (mode === 'password' && !password) || (mode === 'join' && !name.trim())) {
        setError(t.requiredFields);
        return;
      }
      if (!(await siteReady())) return;
      if (mode === 'password') return done(await signIn(email.trim(), password));
      const out =
        mode === 'join' ? await joinStart(name.trim(), email.trim(), note.trim()) : await codeStart(email.trim());
      setVerify({ token: out.verifyToken, sentTo: out.sentTo });
      setMailCode('');
    });
  const checkMailCode = () =>
    run(async () => {
      if (verify) done(await codeVerify(verify.token, mailCode.trim()));
    });
  const resend = () =>
    run(async () => {
      if (!verify) return;
      const out = await codeResend(verify.token);
      setVerify({ token: out.verifyToken, sentTo: out.sentTo });
      setInfo(t.resent);
    });
  const checkTwoFactor = () =>
    run(async () => {
      onSignedIn(await twoFactor(pending, code.trim()));
    });

  const switchTo = (m: Mode) => {
    if (lock.current) return;
    resetScroll();
    setMode(m);
    setPassword('');
    setError('');
    setInfo('');
    setVerify(null);
  };
  const back = () => {
    if (lock.current) return;
    resetScroll();
    setPending('');
    setCode('');
    setVerify(null);
    setMailCode('');
    setError('');
    setInfo('');
  };

  let body: React.ReactNode;
  const serverField = builtInSite() ? null : (
    <Field
      label={t.server}
      placeholder={t.serverHint}
      value={site}
      onChangeText={setSite}
      autoCapitalize="none"
      autoCorrect={false}
      keyboardType="url"
    />
  );
  const messages = (
    <>
      {!!info && <Flash text={info} />}
      {!!error && <Flash kind="bad" text={error} />}
    </>
  );
  if (pending) {
    body = (
      <>
        <Text style={[st.h1, titleType]}>{t.twoFactorTitle}</Text>
        {messages}
        <Field
          label={t.code}
          hint={t.codeHint}
          autoCapitalize="none"
          autoCorrect={false}
          value={code}
          onChangeText={setCode}
          autoFocus
          keyboardType="default"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={20}
          onSubmitEditing={checkTwoFactor}
        />
        <Button title={t.verify} disabled={!code.trim()} onPress={checkTwoFactor} busy={busy} />
        <Button kind="link" disabled={busy} title={t.back} onPress={back} />
      </>
    );
  } else if (verify) {
    body = (
      <>
        <Text style={[st.h1, titleType]}>{w('page.auth.enterYourCode')}</Text>
        <Text style={st.sub}>
          {w('page.auth.weSentA6Digit')}
          <Text style={type(700)}>{verify.sentTo}</Text>
          {w('page.auth.itWorksFor10Minutes')} {w('page.auth.checkYourSpamFolderToo')}
        </Text>
        {messages}
        <Field
          label={w('page.auth.code')}
          placeholder={w('page.auth.enterThe6DigitCode')}
          value={mailCode}
          onChangeText={setMailCode}
          autoFocus
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          onSubmitEditing={checkMailCode}
        />
        <Button
          title={mode === 'join' ? w('page.auth.verifyAndSendRequest') : w('page.auth.signIn')}
          onPress={checkMailCode}
          disabled={mailCode.trim().length !== 6}
          busy={busy}
        />
        <View style={st.actions}>
          <Button kind="link" disabled={busy} title={w('page.auth.resendCode')} onPress={resend} />
          <Button kind="link" disabled={busy} title={w('page.auth.changeEmail')} onPress={back} />
        </View>
      </>
    );
  } else if (mode === 'join') {
    body = (
      <>
        <Text style={[st.h1, titleType]}>{w('page.auth.applyAsATasker')}</Text>
        <View style={st.steps}>
          {[
            w('page.auth.verifyYourEmailAndSubmit'),
            w('page.auth.waitForAnAdministratorTo'),
            w('page.auth.setYourPasswordAndOpen'),
          ].map((x, i) => (
            <View key={x} style={st.step}>
              <Text style={st.stepN}>{i + 1}</Text>
              <Text style={st.stepText}>{x}</Text>
            </View>
          ))}
        </View>
        {messages}
        {serverField}
        <Field
          icon="user"
          label={w('page.auth.yourName')}
          value={name}
          onChangeText={setName}
          textContentType="name"
          autoComplete="name"
          maxLength={60}
        />
        <Field
          icon="mail"
          label={w('common.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          autoComplete="email"
        />
        <Field
          label={w('page.auth.noteForTheAdminOptional')}
          placeholder={w('page.auth.eGWhatYoullWork')}
          value={note}
          onChangeText={setNote}
          maxLength={500}
          multiline
        />
        <Button title={w('page.auth.sendCode')} onPress={go} busy={busy} />
        <Button kind="link" disabled={busy} title={t.haveAccount} onPress={() => switchTo('password')} />
      </>
    );
  } else {
    body = (
      <>
        <Text accessibilityRole="header" style={[st.h1, titleType]}>
          {t.signIn}
        </Text>
        <View style={st.tabs} accessibilityRole="tablist">
          {(['password', 'code'] as const).map(m => (
            <Pressable
              key={m}
              accessibilityRole="tab"
              disabled={busy}
              accessibilityState={{ selected: mode === m }}
              style={[st.tab, mode === m && st.tabOn]}
              onPress={() => mode !== m && switchTo(m)}
            >
              <Text style={[st.tabText, mode === m && st.tabTextOn]}>{m === 'password' ? t.byPassword : t.byCode}</Text>
            </Pressable>
          ))}
        </View>
        {messages}
        {serverField}
        <Field
          icon="mail"
          label={mode === 'password' ? w('page.auth.emailOrAccountName') : w('common.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType={mode === 'code' ? 'emailAddress' : 'username'}
          autoComplete={mode === 'code' ? 'email' : 'username'}
          onSubmitEditing={mode === 'code' ? go : undefined}
        />
        {mode === 'password' ? (
          <Field
            key="password"
            icon="lock"
            label={t.password}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            maxLength={200}
            textContentType="password"
            autoComplete="password"
            onSubmitEditing={go}
          />
        ) : (
          <Text style={st.sub}>{w('page.auth.enterYourEmailAndWell')}</Text>
        )}
        <Button title={mode === 'password' ? t.signIn : t.sendCode} onPress={go} busy={busy} style={{ marginTop: 6 }} />
        <View style={st.apply}>
          <Text style={st.applyLabel}>{lang === 'zh' ? '还没有账号？' : 'New here?'}</Text>
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => switchTo('join')} style={st.join}>
            <Text style={st.link}>{w('page.auth.applyAsATasker')}</Text>
          </Pressable>
        </View>
        <Text style={st.note}>
          {w('page.auth.youStaySignedInFor')} {w('page.auth.forClientAccessContactYour')}
        </Text>
      </>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={scroll}
          contentContainerStyle={st.wrap}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={st.form}>
            <View style={st.brand}>
              <Image
                source={require('../../../assets/logo-wordmark.png')}
                style={st.logo}
                resizeMode="contain"
                accessibilityLabel={t.appName}
              />
              <View pointerEvents="none" accessible={false} style={st.drawing}>
                <Svg width="100%" height="100%" viewBox="0 0 152 120" fill="none">
                  <Path
                    d="M0 79 135 1M18 91 151 14M37 102 152 36M56 113 152 58M80 120 152 79M20 51 138 119M38 40 152 106M56 29 152 84M74 18 152 63M92 7 152 41"
                    stroke="#e2e6ec"
                  />
                  <Path
                    d="m45 58 35-20 35 20v40l-35 20-35-20zM45 58l35 20 35-20M80 78v40"
                    stroke="#adb8ca"
                    strokeDasharray="3 3"
                  />
                  <Path d="m45 38 35-20 35 20v40L80 98 45 78z" fill="#fff1ad" />
                  <Path d="m45 38 35 20v40L45 78z" fill={c.act} />
                  <Path d="m80 58 35-20v40L80 98z" fill="#e5b633" />
                  <Path
                    d="m45 38 35-20 35 20v40L80 98 45 78zM45 38l35 20 35-20M80 58v40M62.5 28l35 20v40M97.5 28l-35 20v40M45 58l35 20 35-20"
                    stroke={c.ink}
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
            </View>
            <FestivalBanner />
            {body}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  form: { maxWidth: 440, width: '100%' },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  logo: { width: '46%', maxWidth: 158, height: 40 },
  drawing: { width: '46%', maxWidth: 160, aspectRatio: 152 / 120 },
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: c.hover, marginBottom: 24 },
  tab: { flex: 1, minHeight: 44, padding: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: c.surface },
  tabText: { fontSize: fs.base, color: c.muted, textAlign: 'center', ...type(500) },
  tabTextOn: { color: c.text, ...type(700) },
  h1: { fontSize: 32, color: c.text, marginBottom: 20 },
  sub: { fontSize: fs.base, color: c.muted, lineHeight: 21, marginBottom: 14, ...type(400) },
  note: {
    fontSize: fs.sm,
    color: c.muted,
    lineHeight: 21,
    textAlign: 'center',
    paddingTop: 18,
    borderTopWidth: 1,
    borderColor: c.line,
    ...type(400),
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  apply: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: 6,
    marginVertical: 12,
  },
  applyLabel: { fontSize: fs.base, color: c.muted, ...type(400) },
  join: { justifyContent: 'center', minHeight: 48 },
  link: { fontSize: fs.base, color: c.ink, textDecorationLine: 'underline', ...type(600) },
  steps: { gap: 8, marginBottom: 16 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepN: {
    minWidth: 24,
    minHeight: 24,
    lineHeight: 24,
    textAlign: 'center',
    backgroundColor: c.act,
    color: c.text,
    borderRadius: radius,
    fontSize: fs.sm,
    ...type(800, true),
  },
  stepText: { flex: 1, fontSize: fs.sm, color: c.text2, ...type(400) },
});
