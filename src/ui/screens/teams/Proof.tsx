// The site asks an admin for their password again before some changes: the form for it
import { useState } from 'react';
import { Text, View } from 'react-native';
import type { Proof } from '../../../services/features';
import { t } from '../../../services/i18n';
import { Button, Field, Flash, words } from '../../components';

/** wrong: why the last try was refused */
export function ProofForm({
  what,
  wrong,
  busy,
  send,
  cancel,
}: {
  what: string;
  wrong: string;
  busy: boolean;
  send: (proof: Proof) => void;
  cancel: () => void;
}) {
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  return (
    <View style={{ gap: 8 }}>
      <Text style={words.lead}>{what}</Text>
      <Flash kind="bad" text={wrong} />
      <Field
        label={t.password}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        autoCapitalize="none"
        maxLength={200}
      />
      <Field
        label={t.teams.codeIfOn}
        value={otp}
        onChangeText={setOtp}
        autoComplete="one-time-code"
        autoCapitalize="none"
        maxLength={40}
      />
      <View style={words.pills}>
        <Button
          small
          title={t.teams.confirm}
          busy={busy}
          disabled={!password}
          onPress={() => send({ password, ...(otp.trim() ? { otp: otp.trim() } : {}) })}
        />
        <Button small kind="ghost" title={t.cancel} disabled={busy} onPress={cancel} />
      </View>
    </View>
  );
}
