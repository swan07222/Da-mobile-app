import { useEffect, useMemo, useState } from 'react';
import { Modal, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorText, post } from '../../../services/api';
import { type Directory, foundPeople, peopleGroups } from '../../../services/chat/directory';
import { t, w } from '../../../services/i18n';
import { Button, Empty, Flash, Input, KeyboardScreen, ModalHead } from '../../components';
import { useMotion } from '../../components/Motion';
import { c, fs, type } from '../../theme';
import { loadPeople, toggled } from './conversationData';
import { PersonRow } from './PersonRow';
import { useAccountName } from './useAccountName';
import { useAct } from './useAct';

const NOBODY = new Set<string>();

/** Ticks people: for a new group (two or more, and its name) or, with `invite`, for a group that exists (`have` are in it already) */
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
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [q, setQ] = useState('');
  const { busy, error, setError, act } = useAct();
  // exactly the account name typed, which the list does not show (it may be an email address)
  const byAccount = useAccountName(visible ? q : '');
  useEffect(() => {
    if (!visible) return;
    setQ('');
    setError('');
    setPicked([]);
    setName('');
  }, [visible, setError]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is a reason to ask again
  useEffect(() => {
    if (!visible) return;
    let active = true;
    setFailed('');
    loadPeople().then(
      d => {
        if (active) {
          setData(d);
          setFailed('');
        }
      },
      e => {
        if (active) setFailed(errorText(e, t.network, t.serverError));
      },
    );
    return () => {
      active = false;
    };
  }, [visible, attempt]);

  const groups = useMemo(() => {
    if (!data) return [];
    const listed = peopleGroups(data, q, have);
    // the account that was typed exactly, when no name shows it
    const shown = new Set([...(have ?? []), ...listed.flatMap(g => g.data.map(x => x.p.id))]);
    return byAccount.id && !shown.has(byAccount.id) ? foundPeople(data, q, NOBODY, byAccount.id) : listed;
  }, [data, q, have, byAccount.id]);
  const ready = invite ? picked.length > 0 : picked.length >= 2 && Boolean(name.trim());
  function makeGroup() {
    if (busy || !ready) return;
    void act('group', async () => {
      if (invite) {
        await post(`/chat/api/c/${invite}/members`, { members: picked });
        open(invite, '');
      } else {
        const d = await post<{ id: string }>('/chat/api/groups', { name: name.trim(), members: picked });
        open(d.id, name.trim());
      }
    });
  }
  const said = error || byAccount.error;
  return (
    <Modal visible={visible} animationType={motion ? 'slide' : 'none'} onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
        <KeyboardScreen>
          <ModalHead title={invite ? w('chat.dialogs.addPeople') : w('chat.dialogs.newGroup')} close={close} />
          <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
            {!invite && (
              <Input
                placeholder={w('chat.dialogs.groupName')}
                value={name}
                onChangeText={setName}
                maxLength={60}
                style={{ marginBottom: 8 }}
              />
            )}
            <Input icon="search" placeholder={w('chat.dialogs.searchTeamsOrNames')} value={q} onChangeText={setQ} />
            {!invite && <Text style={[st.small, { marginTop: 6 }]}>{w('chat.dialogs.groupPickHint')}</Text>}
          </View>
          {!!said && (
            <View style={{ paddingHorizontal: 16 }}>
              <Flash kind="bad" text={said} />
            </View>
          )}
          {!data ? (
            failed ? (
              <Empty title={failed} action={t.retry} onAction={() => setAttempt(n => n + 1)} />
            ) : (
              <Empty busy />
            )
          ) : (
            <SectionList
              keyboardShouldPersistTaps="handled"
              sections={groups}
              keyExtractor={(x, i) => `${x.p.id}:${i}`}
              stickySectionHeadersEnabled
              renderSectionHeader={({ section }) => (
                <Text style={[st.secHead, { backgroundColor: c.surface }]}>{section.title}</Text>
              )}
              ListEmptyComponent={
                <Text style={st.none}>
                  {!data.people.length
                    ? w('chat.dialogs.noOneElseHasAn')
                    : byAccount.busy
                      ? w('chat.ChatList.searching')
                      : w('chat.dialogs.noOneMatchesThatName')}
                </Text>
              }
              renderItem={({ item: { p, lead } }) => (
                <PersonRow
                  p={p}
                  lead={lead}
                  picked={picked.includes(p.id)}
                  onPress={() => setPicked(x => toggled(x, p.id))}
                />
              )}
            />
          )}
          <View style={st.groupFoot}>
            <Text style={[st.small, { flex: 1 }]}>{w('chat.dialogs.groupPicked', { n: picked.length })}</Text>
            <Button
              small
              title={invite ? w('chat.dialogs.add') : w('chat.dialogs.createGroup')}
              busy={busy === 'group'}
              disabled={!ready}
              onPress={makeGroup}
            />
          </View>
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
    fontSize: fs.sm,
    letterSpacing: 0.2,
    ...type(650),
  },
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
