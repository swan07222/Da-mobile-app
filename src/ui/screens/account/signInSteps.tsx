// The steps of the sign-in form (SignIn.tsx). They are called, not mounted as components: React then sees one form whatever
// the step, and keeps the fields two steps share instead of making them again. A code field has a key of its own: it must be
// a new field to take the focus.
import type React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { builtInSite } from '../../../services/config';
import { inARow, lang, t, w } from '../../../services/i18n';
import { Button, Field, Flash } from '../../components';
import { c, fs, title as titleType, type } from '../../theme';
import type { SignInFlow } from './useSignIn';

/** A code the phone may fill in from a message */
const oneTimeCode = {
  autoFocus: true,
  textContentType: 'oneTimeCode',
  autoComplete: 'one-time-code',
} satisfies Partial<React.ComponentProps<typeof Field>>;

const accountField = ({ account, setAccount }: SignInFlow) =>
  ({
    icon: 'user',
    label: t.accountName,
    value: account,
    onChangeText: setAccount,
    autoCapitalize: 'none',
    autoCorrect: false,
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

/** The code of the person's authenticator, after the password */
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

export function joinStep(flow: SignInFlow) {
  const { name, setName, password, setPassword, note, setNote, go, switchTo, busy } = flow;
  return (
    <>
      <Text accessibilityRole="header" style={[st.h1, titleType]}>
        {t.createAccount}
      </Text>
      <Text style={st.sub}>{t.joinLead}</Text>
      {messages(flow)}
      {serverField(flow)}
      <Field
        {...accountField(flow)}
        hint={t.accountNameRule}
        textContentType="username"
        autoComplete="username-new"
        maxLength={64}
      />
      <Field
        icon="user"
        label={t.displayName}
        value={name}
        onChangeText={setName}
        textContentType="name"
        autoComplete="name"
        maxLength={60}
      />
      <Field
        icon="lock"
        label={t.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        maxLength={200}
        textContentType="newPassword"
        autoComplete="new-password"
      />
      <Field
        label={t.joinNote}
        placeholder={t.joinNoteExample}
        value={note}
        onChangeText={setNote}
        maxLength={500}
        multiline
      />
      <Button title={t.createAccount} onPress={go} busy={busy} />
      <Button kind="link" disabled={busy} title={t.haveAccount} onPress={() => switchTo('password')} />
    </>
  );
}

/** The first step: account name and password */
export function firstStep(flow: SignInFlow) {
  const { password, setPassword, go, forgot, switchTo, busy } = flow;
  return (
    <>
      <Text accessibilityRole="header" style={[st.h1, titleType]}>
        {t.signIn}
      </Text>
      {messages(flow)}
      {serverField(flow)}
      <Field {...accountField(flow)} hint={t.accountNameHint} textContentType="username" autoComplete="username" />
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
      <Button title={t.signIn} onPress={go} busy={busy} icon="arrow" style={{ marginTop: 4 }} />
      <View style={st.apply}>
        <Text style={st.applyLabel}>{lang === 'zh' ? '还没有账号？' : 'New here?'}</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => switchTo('join')} style={st.join}>
          <Text style={st.link}>{t.createAccount}</Text>
        </Pressable>
      </View>
      <Text style={st.note}>{inARow(t.staySignedIn, w('page.auth.forClientAccessContactYour'))}</Text>
    </>
  );
}

const st = StyleSheet.create({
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
