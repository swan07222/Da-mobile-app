import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { type Directory, type Person, suggestions } from '../../../services/chat/directory';
import { w } from '../../../services/i18n';
import { Avatar, Flash } from '../../components';
import { c, fs, r, type } from '../../theme';
import { direct, roleTag } from './conversationData';
import { useAct } from './useAct';

/** No chats yet: who to write to first (the own team's leader, then studio staff), one press each */
export function Suggest({
  people,
  open,
}: {
  people: Directory | null;
  open: (cv: { id: string; title: string }) => void;
}) {
  const { busy, error, act } = useAct();
  if (!people) return null;
  const list = suggestions(people);
  if (!list.length) return null;
  const start = (p: Person) => {
    if (!busy) void act(p.id, async () => open({ id: await direct(p.id), title: p.name }));
  };
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={[st.small, { marginBottom: 6 }]}>{w('chat.ChatList.suggestWho')}</Text>
      {list.map(p => (
        <Pressable
          key={p.id}
          disabled={!!busy}
          onPress={() => start(p)}
          accessibilityRole="button"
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
