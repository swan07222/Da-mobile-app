// The steps of the sign-in form (SignIn.tsx). They are called, not mounted as components: React then sees one form whatever
// the step, and keeps the fields two steps share instead of making them again. A code field has a key of its own: it must be
// a new field to take the focus.
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { builtInSite } from '../../../services/config';
import { inARow, lang, t, w } from '../../../services/i18n';
import { Button, Field, Flash, JoinSteps } from '../../components';
import { c, fs, title as titleType, type } from '../../theme';
import type { SignInFlow } from './useSignIn';

/** A code the phone may fill in from a message */
const oneTimeCode = {
  autoFocus: true,
  textContentType: 'oneTimeCode',
  autoComplete: 'one-time-code',
} satisfies Partial<React.ComponentProps<typeof Field>>;

const emailField = ({ email, setEmail }: SignInFlow) =>
  ({
    icon: 'mail',
    value: email,
    onChangeText: setEmail,
    autoCapitalize: 'none',
    autoCorrect: false,
    keyboardType: 'email-address',
  }) satisfies Partial<React.ComponentProps<typeof Field>>;

const serverField = ({ site, setSite }: SignInFlow) =>
  builtInSite() ? null : (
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

const messages = ({ info, error }: SignInFlow) => (
  <>
    {!!info && <Flash text={info} />}
    {!!error && <Flash kind="bad" text={error} />}
  </>
);

/** The code of the person's authenticator, after a password or an emailed code */
export function twoFactorStep(flow: SignInFlow) {
  const { code, setCode, checkTwoFactor, busy, back } = flow;
  return (
    <>
      <Text style={[st.h1, titleType]}>{t.twoFactorTitle}</Text>
      {messages(flow)}
      <Field
        key="two-factor"
        label={t.code}
        hint={t.codeHint}
        autoCapitalize="none"
        autoCorrect={false}
        value={code}
        onChangeText={setCode}
        {...oneTimeCode}
        keyboardType="default"
        maxLength={20}
        onSubmitEditing={checkTwoFactor}
      />
      <Button title={t.verify} disabled={!code.trim()} onPress={checkTwoFactor} busy={busy} />
      <Button kind="link" disabled={busy} title={t.back} onPress={back} />
    </>
  );
}

/** The code sent to the email address, to sign in or to send a join request */
export function mailCodeStep(flow: SignInFlow, sentTo: string) {
  const { mode, mailCode, setMailCode, checkMailCode, resend, busy, back } = flow;
  return (
    <>
      <Text style={[st.h1, titleType]}>{w('page.auth.enterYourCode')}</Text>
      <Text style={st.sub}>
        {w('page.auth.weSentA6Digit')}
        <Text style={type(700)}>{sentTo}</Text>
        {w('page.auth.itWorksFor10Minutes')} {w('page.auth.checkYourSpamFolderToo')}
      </Text>
      {messages(flow)}
      <Field
        key="mail-code"
        label={w('page.auth.code')}
        placeholder={w('page.auth.enterThe6DigitCode')}
        value={mailCode}
        onChangeText={setMailCode}
        {...oneTimeCode}
        keyboardType="number-pad"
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
}

export function joinStep(flow: SignInFlow) {
  const { name, setName, note, setNote, go, switchTo, busy } = flow;
  return (
    <>
      <Text style={[st.h1, titleType]}>{w('page.auth.applyAsATasker')}</Text>
      <JoinSteps current={0} />
      {messages(flow)}
      {serverField(flow)}
      <Field
        icon="user"
        label={w('page.auth.yourName')}
        value={name}
        onChangeText={setName}
        textContentType="name"
        autoComplete="name"
        maxLength={60}
      />
      <Field {...emailField(flow)} label={w('common.email')} textContentType="emailAddress" autoComplete="email" />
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
}

/** The first step: a password, or an email address to send a code to */
export function firstStep(flow: SignInFlow) {
  const { mode, password, setPassword, go, forgot, switchTo, busy } = flow;
  return (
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
      {messages(flow)}
      {serverField(flow)}
      <Field
        {...emailField(flow)}
        label={mode === 'password' ? w('page.auth.emailOrAccountName') : w('common.email')}
        textContentType={mode === 'code' ? 'emailAddress' : 'username'}
        autoComplete={mode === 'code' ? 'email' : 'username'}
        onSubmitEditing={mode === 'code' ? go : undefined}
      />
      {mode === 'password' ? (
        <>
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
          <Pressable accessibilityRole="link" disabled={busy} onPress={forgot} style={st.forgot}>
            <Text style={st.link}>{w('page.auth.forgotYourPassword')}</Text>
          </Pressable>
        </>
      ) : (
        <Text style={st.sub}>{w('page.auth.enterYourEmailAndWell')}</Text>
      )}
      <Button
        title={mode === 'password' ? t.signIn : t.sendCode}
        onPress={go}
        busy={busy}
        icon="arrow"
        style={{ marginTop: 4 }}
      />
      <View style={st.apply}>
        <Text style={st.applyLabel}>{lang === 'zh' ? '还没有账号？' : 'New here?'}</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => switchTo('join')} style={st.join}>
          <Text style={st.link}>{w('page.auth.applyAsATasker')}</Text>
        </Pressable>
      </View>
      <Text style={st.note}>{inARow(t.staySignedIn, w('page.auth.forClientAccessContactYour'))}</Text>
    </>
  );
}

const st = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 26,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    marginBottom: 20,
  },
  tab: {
    minHeight: 44,
    paddingHorizontal: 1,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
    marginBottom: -1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { borderBottomColor: c.act },
  tabText: { fontSize: fs.base, color: c.muted, textAlign: 'center', ...type(500) },
  tabTextOn: { color: c.text, ...type(700) },
  h1: { fontSize: 34, color: c.text, marginBottom: 6 },
  sub: { fontSize: fs.base, color: c.muted, lineHeight: 21, marginBottom: 14, ...type(400) },
  note: {
    fontSize: 13,
    color: c.muted,
    lineHeight: 19,
    textAlign: 'center',
    paddingTop: 14,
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
    marginVertical: 6,
  },
  applyLabel: { fontSize: fs.base, color: c.muted, ...type(400) },
  join: { justifyContent: 'center', minHeight: 48 },
  forgot: { alignSelf: 'flex-end', justifyContent: 'center', minHeight: 44, marginTop: -12, marginBottom: 4 },
  link: { fontSize: fs.base, color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
