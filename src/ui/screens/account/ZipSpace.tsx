import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { fmtBytes } from '../../../services/format';
import { t } from '../../../services/i18n';
import { removeZips, zipSpace } from '../../../services/tasks/zips';
import { Button, confirm } from '../../components';
import { st } from './parts';

/** The room the task ZIPs take on this phone, and a way to free it. They also go by themselves (services/tasks/zips.ts) */
export function ZipSpace() {
  const [bytes, setBytes] = useState(0);
  const look = useCallback(() => setBytes(zipSpace()), []);
  useFocusEffect(look);
  if (!bytes) return null;
  const free = () =>
    confirm(t.zipSpace, t.zipSpaceAsk, {
      text: t.zipSpaceFree,
      destructive: true,
      onPress: () => {
        removeZips();
        look();
      },
    });
  return (
    <View style={[st.group, st.row, { borderBottomWidth: 1 }]}>
      <View style={{ flex: 1 }}>
        <Text style={st.label}>{t.zipSpace}</Text>
        <Text style={st.hint}>{fmtBytes(bytes)}</Text>
      </View>
      <Button small kind="ghost" title={t.zipSpaceFree} onPress={free} />
    </View>
  );
}
