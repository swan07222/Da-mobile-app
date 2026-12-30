import { useEffect, useEffectEvent, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  type Account,
  checkSession,
  errorText,
  me,
  page,
  readJson,
  request,
  serverFailed,
  sessionId,
} from '../../../services/api';
import { encodeForm, FORM_TYPE } from '../../../services/form';
import { t } from '../../../services/i18n';
import { Button, Field, Flash, KeyboardScreen } from '../../components';
import { CompanyLogo } from '../../components/CompanyLogo';
import { c, title } from '../../theme';
import { askSignOut } from './askSignOut';
import { shownAccount } from '../../../services/format';

type Settings = { forced: boolean; askName: boolean; error?: string };
const path = '/account/password';

export default function Password({
  account,
  done,
  signOut,
}: {
  account: Account;
  done: (a: Account) => void;
  signOut: () => void;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [name, setName] = useState(account.name);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(save: boolean) {
    const session = sessionId();
    setBusy(true);
    setError('');
    try {
      if (save) {
        if (password !== confirm) {
          setError(t.mismatch);
          return;
        }
        const fields = { password, confirm, name: settings?.askName ? name.trim() : '', next: '/chat' };
        const response = await request(path, {
          method: 'POST',
          headers: { ...FORM_TYPE, 'X-M3D-Page': '1' },
          body: encodeForm(fields),
        });
        if (!response.ok) {
          const data = await readJson(response);
          setError(data?.props?.error || t.error);
          return;
        }
        setPassword('');
        setConfirm('');
      }
      // The server exempts some client-only accounts, even when the account flag is set.
      const { props } = await page<Settings>(path);
      if (typeof props?.forced !== 'boolean') throw new Error('Invalid password page');
      if (props.forced) {
        setSettings(props);
        if (save) setError(props.error || t.error);
        return;
      }
      checkSession(session);
      const updated = await me();
      checkSession(session);
      done({ ...updated, mustSetPassword: false });
    } catch (e) {
      setError(errorText(e, t.network, serverFailed(e) ? t.serverError : t.error));
    } finally {
      setBusy(false);
    }
  }
  const checkPassword = useEffectEvent(() => run(false));
  useEffect(() => {
    void checkPassword();
  }, []);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardScreen>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            padding: 24,
            gap: 14,
            width: '100%',
            alignSelf: 'center',
            maxWidth: 488,
          }}
        >
          <CompanyLogo style={{ width: 122, height: 36, marginBottom: 10 }} accessibilityLabel={t.appName} />
          <Text style={{ ...title, fontSize: 30, color: c.ink }}>{t.setPassword}</Text>
          <Text style={{ color: c.text }}>{shownAccount(account.email)}</Text>
          {!!error && <Flash kind="bad" text={error} />}
          {settings && (
            <View>
              {settings.askName && (
                <Field label={t.name} icon="user" value={name} onChangeText={setName} maxLength={200} />
              )}
              <Field
                secureTextEntry
                autoComplete="new-password"
                label={t.password}
                icon="lock"
                value={password}
                onChangeText={setPassword}
              />
              <Field
                secureTextEntry
                autoComplete="new-password"
                label={t.confirmPassword}
                icon="lock"
                value={confirm}
                onChangeText={setConfirm}
              />
            </View>
          )}
          <Button
            title={settings ? t.setPassword : t.retry}
            busy={busy}
            disabled={!!settings && (!password || !confirm)}
            onPress={() => run(!!settings)}
          />
          <Button kind="link" title={t.signOut} onPress={() => askSignOut(signOut, true)} />
        </ScrollView>
      </KeyboardScreen>
    </SafeAreaView>
  );
}
