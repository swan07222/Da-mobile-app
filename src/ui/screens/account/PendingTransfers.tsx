import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { clearRecoveryNotice } from '../../../services/background';
import { fmtBytes } from '../../../services/format';
import { t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { discard, pending, type Transfer } from '../../../services/tasks/transfers';
import { Button, confirm, Flash } from '../../components';
import { c, fs, r as radius, type } from '../../theme';

/** Task ZIPs whose download or upload was cut off: go on with one, or throw it away */
export function PendingTransfers() {
  const [items, setItems] = useState<Transfer[]>([]);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    try {
      setItems(pending());
      clearRecoveryNotice();
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(refresh);
  const remove = (item: Transfer) =>
    confirm(item.name, t.discardHint, {
      text: t.discardZip,
      destructive: true,
      onPress: () => {
        try {
          discard(item);
          refresh();
        } catch {
          setFailed(true);
        }
      },
    });
  if (!items.length && !failed) return null;
  return (
    <View style={st.card}>
      <Text style={st.title}>
        {t.transfers} · {items.length}
      </Text>
      {failed && <Flash kind="bad" text={t.storageError} />}
      {items.map(item => {
        const { org, id, tab, title } = item;
        const action = item.kind === 'download' ? t.restartZip : item.checking ? t.checkZip : t.resumeZip;
        return (
          <View key={item.key} style={{ gap: 6, borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }}>
            <Text style={st.label} numberOfLines={1}>
              {title} · {org}
            </Text>
            <Text style={st.hint} numberOfLines={2}>
              {item.name}
            </Text>
            {!!item.size && (
              <Text style={st.hint}>
                {fmtBytes(item.received)} / {fmtBytes(item.size)}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button
                small
                title={action}
                onPress={() => go({ name: 'Task', params: { org, id, tab, title } })}
                style={{ flexGrow: 1 }}
              />
              <Button small kind="ghost" title={t.discardZip} onPress={() => remove(item)} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16, gap: 10 },
  label: { flexShrink: 1, lineHeight: 21, fontSize: fs.base, color: c.text, ...type(500) },
  hint: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
  title: { fontSize: fs.md, color: c.text, ...type(700) },
});
