import { useState } from 'react';
import { Text, View } from 'react-native';
import { savePreference } from '../../../services/database';
import { reportsOn } from '../../../services/diagnostics';
import { lang, t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { tell } from '../../components';
import { LinkRow, st, Toggle } from './parts';

/** A yes or no kept with the account on this phone; no when the storage cannot be read, as nothing is sent then */
function useFlag(key: Parameters<typeof reportsOn>[0]) {
  const [on, setOn] = useState(() => {
    try {
      return reportsOn(key);
    } catch {
      return false;
    }
  });
  const change = (value: boolean) => {
    try {
      savePreference(key, value ? '1' : '0');
      setOn(value);
    } catch {
      tell(t.storageError);
    }
  };
  return [on, change] as const;
}

function Row({
  label,
  value,
  onChange,
  last,
}: {
  label: string;
  value: boolean;
  onChange: (on: boolean) => void;
  last: boolean;
}) {
  return (
    <View style={[st.row, last && { borderBottomWidth: 0 }]}>
      <Text style={[st.label, { flex: 1 }]}>{label}</Text>
      <Toggle label={label} value={value} onChange={onChange} />
    </View>
  );
}

/** What the app may tell the platform when something goes wrong (services/diagnostics.ts), and what it does with information */
export function Reporting() {
  const [screens, setScreens] = useFlag('diagnostics');
  const [transfers, setTransfers] = useFlag('transferDiagnostics');
  const screenLabel =
    lang === 'zh'
      ? '向平台发送崩溃和页面错误的类型（与账号关联，不含内容）'
      : 'Send the type of a crash or screen error to the platform with my account ID, never any content';

  const transferLabel =
    lang === 'zh'
      ? '同时报告传输错误类型（不含文件名或内容）'
      : 'Include transfer error types without file names or contents';

  return (
    <View style={st.group}>
      <Row label={screenLabel} value={screens} onChange={setScreens} last={false} />
      {screens && <Row label={transferLabel} value={transfers} onChange={setTransfers} last={false} />}
      <LinkRow label={t.privacy} last onPress={() => go({ name: 'Privacy' })} />
    </View>
  );
}
