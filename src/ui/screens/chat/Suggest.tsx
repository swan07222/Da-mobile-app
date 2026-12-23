import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { errorText } from '../../../services/api';
import { type Directory, type Person, suggestions } from '../../../services/chat/directory';
import { t, w } from '../../../services/i18n';
import { Avatar, Flash } from '../../components';
import { c, fs, r, type } from '../../theme';
import { direct, roleTag } from './conversationData';

/** No chats yet: who to write to first (the own team's leader, then studio staff), one press each */
export function Suggest({
  people,
  open,
}: {
  people: Directory | null;
  open: (cv: { id: string; title: string }) => void;
}) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  if (!people) return null;
  const list = suggestions(people);
  if (!list.length) return null;
  const start = async (p: Person) => {
    if (busy) return;
    setBusy(p.id);
    setError('');
    try {
      open({ id: await direct(p.id), title: p.name });
    } catch (e) {
      setError(errorText(e, t.network));
    }
    setBusy('');
  };
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={[st.small, { marginBottom: 6 }]}>{w('chat.ChatList.suggestWho')}</Text>
      {list.map(p => (
        <Pressable
          key={p.id}
          disabled={!!busy}
          onPress={() => start(p)}
          style={({ pressed }) => [st.suggest, pressed && { backgroundColor: c.hover }]}
        >
          <Avatar id={p.id} name={p.name} initials={p.initials} photo={p.photo} size={30} />
          <View style={{ flex: 1 }}>
            <Text style={st.itemTitle} numberOfLines={1}>
              {p.name}
            </Text>
            {!!roleTag(p) && <Text style={st.small}>{roleTag(p)}</Text>}
          </View>
          {busy === p.id && <ActivityIndicator color={c.ink} size="small" />}
        </Pressable>
      ))}
      {!!error && <Flash kind="bad" text={error} />}
    </View>
  );
}

const st = StyleSheet.create({
  suggest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
    marginBottom: 6,
  },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
});
