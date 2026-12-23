import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorText, post } from '../../../services/api';
import { type Directory, type Person, peopleGroups } from '../../../services/chat/directory';
import { t, w } from '../../../services/i18n';
import { Avatar, Button, Checkbox, Empty, Flash, Input, KeyboardScreen, ModalHead } from '../../components';
import { useMotion } from '../../components/Motion';
import { c, fs, type } from '../../theme';
import { direct, loadPeople } from './conversationData';

/**
 * Pick people. A direct message (a tap opens it), a new group (tick two or more, name it) or, with `invite`, more people
 * for a group that exists (`have` are in it already).
 */
export function People({
  visible,
  close,
  open,
  invite,
  have,
}: {
  visible: boolean;
  close: () => void;
  open: (id: string, title: string) => void;
  invite?: string;
  have?: string[];
}) {
  const motion = useMotion();
  const [data, setData] = useState<Directory | null>(null);
  const [grouping, setGrouping] = useState(Boolean(invite));
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!visible) return;
    setQ('');
    setError('');
    setPicked([]);
    setName('');
    setGrouping(Boolean(invite));
    let active = true;
    loadPeople().then(
      d => {
        if (active) {
          setData(d);
          setFailed(false);
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [visible, invite]);

  const groups = useMemo(() => (data ? peopleGroups(data, q, have) : []), [data, q, have]);
  const tick = (id: string) => setPicked(x => (x.includes(id) ? x.filter(y => y !== id) : [...x, id]));
  const ready = invite ? picked.length > 0 : picked.length >= 2 && Boolean(name.trim());
  async function makeGroup() {
    if (busy || !ready) return;
    setBusy('group');
    setError('');
    try {
      if (invite) {
        await post(`/chat/api/c/${invite}/members`, { members: picked });
        open(invite, '');
      } else {
        const d = await post<{ id: string }>('/chat/api/groups', { name: name.trim(), members: picked });
        open(d.id, name.trim());
      }
    } catch (e) {
      setError(errorText(e, t.network));
    }
    setBusy('');
  }
  const pick = async (p: Person) => {
    if (grouping) {
      tick(p.id);
      return;
    }
    if (busy) return;
    setBusy(p.id);
    setError('');
    try {
      open(await direct(p.id), p.name);
    } catch (e) {
      setError(errorText(e, t.network));
    }
    setBusy('');
  };
  return (
    <Modal visible={visible} animationType={motion ? 'slide' : 'none'} onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
        <KeyboardScreen>
          <ModalHead
            title={
              invite
                ? w('chat.dialogs.addPeople')
                : grouping
                  ? w('chat.dialogs.newGroup')
                  : w('chat.ChatList.newMessage')
            }
            close={close}
          />
          <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
            {grouping && !invite && (
              <Input
                placeholder={w('chat.dialogs.groupName')}
                value={name}
                onChangeText={setName}
                maxLength={60}
                style={{ marginBottom: 8 }}
              />
            )}
            <Input
              icon="search"
              placeholder={w('chat.dialogs.searchTeamsOrNames')}
              value={q}
              onChangeText={setQ}
              autoFocus={!grouping}
            />
            {!grouping && data && data.people.length >= 2 && (
              <Button
                kind="ghost"
                small
                icon="users"
                title={w('chat.dialogs.newGroup')}
                onPress={() => {
                  setGrouping(true);
                  setError('');
                }}
                style={{ alignSelf: 'flex-start', marginTop: 8 }}
              />
            )}
            {grouping && !invite && <Text style={[st.small, { marginTop: 6 }]}>{w('chat.dialogs.groupPickHint')}</Text>}
          </View>
          {!!error && (
            <View style={{ paddingHorizontal: 16 }}>
              <Flash kind="bad" text={error} />
            </View>
          )}
          {!data ? (
            failed ? (
              <Empty title={t.network} action={t.retry} onAction={() => loadPeople().then(setData, () => {})} />
            ) : (
              <Empty busy />
            )
          ) : (
            <SectionList
              sections={groups}
              keyExtractor={(x, i) => `${x.p.id}:${i}`}
              stickySectionHeadersEnabled
              renderSectionHeader={({ section }) => (
                <Text style={[st.secHead, { backgroundColor: c.surface }]}>{section.title}</Text>
              )}
              ListEmptyComponent={
                <Text style={st.none}>
                  {data.people.length ? w('chat.dialogs.noOneMatchesThatName') : w('chat.dialogs.noOneElseHasAn')}
                </Text>
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => pick(item.p)}
                  style={({ pressed }) => [st.item, pressed && { backgroundColor: c.hover }]}
                >
                  <Avatar
                    id={item.p.id}
                    name={item.p.name}
                    initials={item.p.initials}
                    photo={item.p.photo}
                    size={36}
                    online={item.p.online}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={st.itemTitle} numberOfLines={1}>
                      {item.p.name}
                    </Text>
                    <Text style={st.small} numberOfLines={1}>
                      {[item.lead ? w('chat.dialogs.teamLeader') : '', item.p.roles, item.p.group]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  {busy === item.p.id && <ActivityIndicator color={c.ink} size="small" />}

                  {grouping && <Checkbox on={picked.includes(item.p.id)} />}
                </Pressable>
              )}
            />
          )}
          {grouping && (
            <View style={st.groupFoot}>
              <Text style={[st.small, { flex: 1 }]}>{w('chat.dialogs.groupPicked', { n: picked.length })}</Text>
              {!invite && (
                <Button
                  kind="ghost"
                  small
                  title={t.cancel}
                  onPress={() => {
                    setGrouping(false);
                    setPicked([]);
                  }}
                />
              )}
              <Button
                small
                title={invite ? w('chat.dialogs.add') : w('chat.dialogs.createGroup')}
                busy={busy === 'group'}
                disabled={!ready}
                onPress={makeGroup}
              />
            </View>
          )}
        </KeyboardScreen>
      </SafeAreaView>
    </Modal>
  );
}

const st = StyleSheet.create({
  secHead: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    color: c.muted,
    fontSize: 13,
    letterSpacing: 0.2,
    ...type(650),
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  none: { paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: fs.sm, ...type(400) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  groupFoot: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
});
