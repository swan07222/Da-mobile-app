import { useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
import { preference, savePreference } from '../../../services/database';
import { lang, t } from '../../../services/i18n';
import { c, fs, r as radius, type } from '../../theme';

/** A yes or no kept with the account on this phone; no when it was never set or the storage cannot be read */
function useFlag(key: string) {
  const [on, setOn] = useState(() => {
    try {
      return preference(key) === '1';
    } catch {
      return false;
    }
  });
  const change = (value: boolean) => {
    try {
      savePreference(key, value ? '1' : '0');
      setOn(value);
    } catch {
      Alert.alert(t.storageError);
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
      <Text style={st.label}>{label}</Text>
      <Switch
        trackColor={{ false: c.line, true: c.act }}
        thumbColor={c.ink}
        value={value}
        accessibilityLabel={label}
        onValueChange={onChange}
      />
    </View>
  );
}

/** What the app may tell the platform when something goes wrong (services/diagnostics.ts); off until the person turns it on */
export function Reporting() {
  const [screens, setScreens] = useFlag('diagnostics');
  const [transfers, setTransfers] = useFlag('transferDiagnostics');
  const screenLabel =
    lang === 'zh'
      ? '向平台发送页面错误类型（与账号关联）'
      : 'Send screen error types to the platform with my account ID';

  const transferLabel =
    lang === 'zh'
      ? '同时报告传输错误类型（不含文件名或内容）'
      : 'Include transfer error types without file names or contents';

  return (
    <View style={st.group}>
      <Row label={screenLabel} value={screens} onChange={setScreens} last={!screens} />
      {screens && <Row label={transferLabel} value={transfers} onChange={setTransfers} last />}
    </View>
  );
}

const st = StyleSheet.create({
  group: { overflow: 'hidden', backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 12,
    minHeight: 58,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  label: { flex: 1, lineHeight: 21, fontSize: fs.base, color: c.text, ...type(500) },
});
