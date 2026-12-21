// A group's members, as the desktop app's GroupInfoDialog shows them: the owner can take people out; anyone can add
// people, rename the group or leave it.
import { useState } from 'react';
import { Alert, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorText, post } from '../../services/api';
import { currentSite } from '../../services/config';
import { t, w } from '../../services/i18n';
import { c, fs, r, type } from '../theme';
import { Avatar, Button, Flash, Input } from '../components';
import { People } from './Conversations';
import { Icon } from '../icons';

export type GroupConv = {
  id: string;
  title: string;
  owner?: string;
  members: { id: string; name: string; photo: string; online?: boolean }[];
};

export function GroupInfo({
  conv,
  me,
  visible,
  onClose,
  onChanged,
  onLeft,
}: {
  conv: GroupConv;
  me: string;
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
  onLeft: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(conv.title);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const owner = conv.owner === me;

  async function act(key: string, path: string, body: unknown, done: () => void) {
    setBusy(key);
    setError('');
    try {
      await post(path, body);
      done();
    } catch (e) {
      setError(errorText(e, t.network));
    }
    setBusy('');
  }
  const remove = (m: GroupConv['members'][number]) =>
    Alert.alert(w('chat.dialogs.removeQ', { name: m.name }), '', [
      { text: t.cancel, style: 'cancel' },
      {
        text: w('chat.dialogs.removeFromGroup'),
        style: 'destructive',
        onPress: () => act(m.id, `/chat/api/c/${conv.id}/members/${m.id}/remove`, {}, onChanged),
      },
    ]);
  const leave = () =>
    Alert.alert(w('chat.dialogs.leaveGroup'), w('chat.dialogs.leaveGroupQ', { title: conv.title }), [
      { text: t.cancel, style: 'cancel' },
      {
        text: w('chat.dialogs.leaveGroup'),
        style: 'destructive',
        onPress: () => act('leave', `/chat/api/c/${conv.id}/leave`, {}, onLeft),
      },
    ]);
  const members = [...conv.members].sort(
    (a, b) =>
      Number(b.id === conv.owner) - Number(a.id === conv.owner) ||
      Number(b.id === me) - Number(a.id === me) ||
      a.name.localeCompare(b.name),
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
        <View style={st.head}>
          <Text style={st.title}>{w('chat.dialogs.groupInfo')}</Text>
          <Pressable onPress={onClose} style={st.close} accessibilityLabel={w('common.close')}>
            <Icon name="x" size={22} color={c.text2} />
          </Pressable>
        </View>
        <View style={st.top}>
          <Avatar id={conv.id} name={conv.title} size={56} />
          {naming ? (
            <View style={{ alignSelf: 'stretch', gap: 8 }}>
              <Input
                value={name}
                onChangeText={setName}
                maxLength={60}
                autoFocus
                placeholder={w('chat.dialogs.groupName')}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
                <Button
                  kind="ghost"
                  small
                  title={t.cancel}
                  onPress={() => {
                    setNaming(false);
                    setName(conv.title);
                  }}
                />
                <Button
                  small
                  title={w('chat.Composer.save')}
                  busy={busy === 'name'}
                  disabled={!name.trim() || name.trim() === conv.title}
                  onPress={() =>
                    act('name', `/chat/api/c/${conv.id}/rename`, { name: name.trim() }, () => {
                      setNaming(false);
                      onChanged();
                    })
                  }
                />
              </View>
            </View>
          ) : (
            <Pressable
              onPress={() => setNaming(true)}
              accessibilityRole="button"
              accessibilityLabel={w('chat.dialogs.renameGroup')}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={st.name}>{conv.title}</Text>
                <Icon name="pencil" size={16} color={c.muted} />
              </View>
            </Pressable>
          )}
          <Text style={st.small}>{w('chat.dialogs.members', { n: conv.members.length })}</Text>
        </View>
        {!!error && (
          <View style={{ paddingHorizontal: 16 }}>
            <Flash kind="bad" text={error} />
          </View>
        )}
        <Button
          kind="ghost"
          small
          icon="user-plus"
          title={w('chat.dialogs.addPeople')}
          onPress={() => setAdding(true)}
          style={{ alignSelf: 'flex-start', marginHorizontal: 16, marginBottom: 6 }}
        />
        <FlatList
          data={members}
          keyExtractor={m => m.id}
          renderItem={({ item: m }) => (
            <View style={st.item}>
              <Avatar
                id={m.id}
                name={m.name}
                photo={m.photo ? `${currentSite()}${m.photo}` : ''}
                size={36}
                online={m.online}
              />
              <Text style={st.itemName} numberOfLines={1}>
                {m.name}
                {m.id === me ? ` (${w('chat.dialogs.you')})` : ''}
              </Text>
              {m.id === conv.owner && <Text style={st.ownerTag}>{w('chat.dialogs.owner')}</Text>}
              {owner && m.id !== me && (
                <Pressable
                  onPress={() => remove(m)}
                  disabled={busy === m.id}
                  style={st.remove}
                  accessibilityLabel={`${w('chat.dialogs.removeFromGroup')} ${m.name}`}
                >
                  <Text style={{ color: c.bad, fontSize: fs.sm, ...type(600) }}>{w('chat.dialogs.remove')}</Text>
                </Pressable>
              )}
            </View>
          )}
        />
        <View style={st.foot}>
          <Button kind="danger" title={w('chat.dialogs.leaveGroup')} busy={busy === 'leave'} onPress={leave} />
        </View>
        <People
          visible={adding}
          invite={conv.id}
          have={conv.members.map(m => m.id)}
          close={() => setAdding(false)}
          open={() => {
            setAdding(false);
            onChanged();
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

const st = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 4,
    minHeight: 56,
  },
  title: { flex: 1, fontSize: fs.md, color: c.text, ...type(700) },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  top: { alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingBottom: 14 },
  name: { flexShrink: 1, fontSize: fs.lg, color: c.text, textAlign: 'center', ...type(700) },
  small: { fontSize: fs.xs, color: c.muted, ...type(400) },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  itemName: { flex: 1, fontSize: fs.base, color: c.text, ...type(400) },
  ownerTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: r,
    backgroundColor: c.act,
    color: c.actInk,
    fontSize: fs.xs,
    overflow: 'hidden',
    ...type(600),
  },
  remove: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  foot: { padding: 16, borderTopWidth: 1, borderTopColor: c.line },
});
