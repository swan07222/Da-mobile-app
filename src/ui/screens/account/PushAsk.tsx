import { StyleSheet, Text, View } from 'react-native';
import { t } from '../../../services/i18n';
import { Button, Icon } from '../../components';
import { c, fs, type } from '../../theme';
import { usePush } from './usePush';

/** Asks once, above the chats, whether to notify this phone. The phone's own question comes only after a yes */
export function PushAsk({ client }: { client: boolean }) {
  const { undecided, busy, change } = usePush();
  if (!undecided) return null;
  return (
    <View style={st.box}>
      <View style={st.head}>
        <Icon name="bell" size={20} color={c.ink} />
        <Text style={st.ask}>{client ? t.pushAskClient : t.pushAsk}</Text>
      </View>
      <Text style={st.how}>{t.pushAskHow}</Text>
      <View style={st.head}>
        <Button small title={t.turnOn} busy={busy} onPress={() => void change(true)} />
        <Button small kind="ghost" title={t.notNow} disabled={busy} onPress={() => void change(false)} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  box: {
    gap: 8,
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: c.line,
    borderLeftWidth: 4,
    borderLeftColor: c.act,
    borderRadius: 8,
    backgroundColor: c.surface,
  },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  ask: { flex: 1, fontSize: fs.base, lineHeight: 22, color: c.text, ...type(600) },
  how: { fontSize: fs.xs, lineHeight: 18, color: c.muted, ...type(400) },
});
