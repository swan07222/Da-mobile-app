// A group's members, as the desktop app's GroupInfoDialog shows them: the owner can take people out; anyone can add
// people, rename the group or leave it. A help conversation is kept by the site: its members can only be looked at.
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { post } from '../../../services/api';
import { leaveGroup } from '../../../services/chat/membership';
import { t, w } from '../../../services/i18n';
import { Avatar, Button, confirm, Flash, Icon, Input, ModalHead } from '../../components';
import { useMotion } from '../../components/Motion';
import { c, fs, r, type } from '../../theme';
import { People } from './People';
import { useAct } from './useAct';

export type GroupConv = {
  id: string;
  title: string;
  owner?: string;
  help?: boolean;
  members: { id: string; name: string; photo: string; online?: boolean }[];
};

export function GroupInfo({
  conv,
  me,
  visible,
  onClose,
  onChanged,
}: {
  conv: GroupConv;
  me: string;
  visible: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const motion = useMotion();
  const [adding, setAdding] = useState(false);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(conv.title);
  const { busy, error, act } = useAct();
  const owner = conv.owner === me;

  const remove = (m: GroupConv['members'][number]) =>
    confirm(w('chat.dialogs.removeQ', { name: m.name }), '', {
      text: w('chat.dialogs.removeFromGroup'),
      destructive: true,
      onPress: () =>
        act(m.id, async () => {
          await post(`/chat/api/c/${conv.id}/members/${m.id}/remove`, {});
          onChanged();
        }),
    });
  const leave = () =>
    confirm(w('chat.dialogs.leaveGroup'), w('chat.dialogs.leaveGroupQ', { title: conv.title }), {
      text: w('chat.dialogs.leaveGroup'),
      destructive: true,
      onPress: () => act('leave', () => leaveGroup(conv.id)),
    });
  const members = [...conv.members].sort(
    (a, b) =>
      Number(b.id === conv.owner) - Number(a.id === conv.owner) ||
      Number(b.id === me) - Number(a.id === me) ||
      a.name.localeCompare(b.name),
  );

  return (
    <Modal visible={visible} animationType={motion ? 'slide' : 'none'} onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
        <ModalHead title={w('chat.dialogs.groupInfo')} close={onClose} />
        <View style={st.top}>
          <Avatar id={conv.id} name={conv.title} size={56} />
          {conv.help ? (
            <Text style={st.name}>{conv.title}</Text>
          ) : naming ? (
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
                    act('name', async () => {
                      await post(`/chat/api/c/${conv.id}/rename`, { name: name.trim() });
                      setNaming(false);
                      onChanged();
                    })
                  }
                />
              </View>
            </View>
          ) : (
            <Pressable
              onPress={() => {
                setName(conv.title);
                setNaming(true);
              }}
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
        {!conv.help && (
          <Button
            kind="ghost"
            small
            icon="user-plus"
            title={w('chat.dialogs.addPeople')}
            onPress={() => setAdding(true)}
            style={{ alignSelf: 'flex-start', marginHorizontal: 16, marginBottom: 6 }}
          />
        )}
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={members}
          keyExtractor={m => m.id}
          renderItem={({ item: m }) => (
            <View style={st.item}>
              <Avatar id={m.id} name={m.name} photo={m.photo} size={36} online={m.online} />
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
        {!conv.help && (
          <View style={st.foot}>
            <Button kind="danger" title={w('chat.dialogs.leaveGroup')} busy={busy === 'leave'} onPress={leave} />
          </View>
        )}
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
