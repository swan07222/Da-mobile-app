import { useIsFocused } from '@react-navigation/native';
import { useBadgeSync } from '../../services/badges';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { errorText, post } from '../../services/api';
import { shortTime } from '../../services/format';
import { t, w } from '../../services/i18n';
import { c, fs, r, type } from '../theme';
import { Avatar, Badge, Button, Empty, Flash, Input, KeyboardScreen } from '../components';
import { Icon } from '../icons';
import {
  type Directory,
  type Person,
  type Conv,
  conversationSections,
  peerOf,
  suggestions,
} from '../../services/chat/directory';
import {
  direct,
  isListed,
  loadConvs,
  loadPeople,
  previewOf,
  roleTag,
  useLoad,
  usePins,
  useSearch,
} from '../conversationData';

export function Conversations({
  me,
  open,
  onUnread,
}: {
  me: string;
  open: (cv: { id: string; title: string; seq?: number }) => void;
  onUnread: (n: number) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 345;
  const convs = useLoad(loadConvs, 'chat');
  const people = useLoad(loadPeople);
  const focused = useIsFocused();
  useBadgeSync('chat', focused && convs.failed, onUnread);
  const byId = useMemo(() => new Map(people.data?.people.map(p => [p.id, p])), [people.data]);
  const { pins, toggle } = usePins(me);
  const [filter, setFilter] = useState('');
  const [picking, setPicking] = useState(false);
  const found = useSearch(filter);
  const q = filter.trim().toLowerCase();
  const listed = useMemo(() => (convs.data?.conversations || []).filter(isListed), [convs.data]);
  useEffect(() => {
    if (convs.data) onUnread(convs.data.total ?? listed.reduce((n, x) => n + (x.unread || 0), 0));
  }, [convs.data, listed, onUnread]);

  const sections = useMemo(
    () => conversationSections(listed, people.data, byId, me, pins, q),
    [listed, people.data, byId, me, pins, q],
  );
  const role = (cv: Conv) => roleTag(byId.get(peerOf(cv, me)));

  const menu = (cv: Conv) =>
    Alert.alert(cv.title, '', [
      { text: pins.includes(cv.id) ? w('chat.ChatList.unpin') : w('chat.ChatList.pin'), onPress: () => toggle(cv.id) },
      { text: t.cancel, style: 'cancel' },
    ]);

  if (!convs.data)
    return convs.failed ? <Empty title={t.network} action={t.retry} onAction={convs.refresh} /> : <Empty busy />;
  const label = w('chat.ChatList.searchChats');
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={st.searchBar}>
        <View style={st.searchBox}>
          <Icon name="search" size={20} color={c.muted} />
          <TextInput
            style={st.search}
            placeholder={label}
            accessibilityLabel={label}
            placeholderTextColor={c.faint}
            value={filter}
            onChangeText={setFilter}
            returnKeyType="search"
            autoCorrect={false}
          />
          {!!filter && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={w('common.clear')}
              style={st.close}
              onPress={() => setFilter('')}
            >
              <Icon name="x" color={c.muted} />
            </Pressable>
          )}
        </View>
        <Pressable
          style={({ pressed }) => [st.newBtn, pressed && { backgroundColor: c.actHover }]}
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={w('chat.ChatList.newMessage')}
        >
          <Icon name="plus" size={22} color={c.ink} />
        </Pressable>
      </View>
      <SectionList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        sections={sections}
        keyExtractor={x => x.id}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={convs.busy} onRefresh={convs.refresh} colors={[c.ink]} />}
        renderSectionHeader={({ section }) => <Text style={st.secHead}>{section.title}</Text>}
        renderItem={({ item: cv, section }) => {
          const pre = previewOf(cv.last, me);
          const tag = role(cv);
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => open({ id: cv.id, title: cv.title })}
              onLongPress={() => menu(cv)}
              style={({ pressed }) => [st.item, pressed && { backgroundColor: c.hover }]}
            >
              <Avatar
                id={peerOf(cv, me) || cv.id}
                name={cv.title}
                initials={cv.initials}
                photo={cv.photo}
                size={48}
                online={Boolean(cv.online)}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={st.itemTop}>
                  <Text style={[st.itemTitle, cv.unread > 0 && type(700)]} numberOfLines={1}>
                    {cv.title}
                  </Text>
                  {!!tag && !stacked && (
                    <Text style={st.role} numberOfLines={1}>
                      {tag}
                    </Text>
                  )}
                  {section.key === 'pinned' && <Icon name="pin" size={13} color={c.muted} />}
                  <Text style={st.time}>{cv.last ? shortTime(cv.last.at) : ''}</Text>
                </View>
                {!!tag && stacked && <Text style={st.small}>{tag}</Text>}
                <View style={st.itemTop}>
                  {'icon' in pre && pre.icon && <Icon name={pre.icon} size={14} color={c.muted} />}
                  <Text
                    style={[
                      st.preview,
                      cv.unread > 0 && { color: c.text },
                      pre.none && { color: c.faint, fontStyle: 'italic' },
                    ]}
                    numberOfLines={stacked ? 2 : 1}
                  >
                    {pre.text}
                  </Text>
                  <Badge n={cv.unread} />
                </View>
              </View>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <View style={{ paddingBottom: 24 }}>
            {!!q && !sections.length && <Text style={st.none}>{w('chat.ChatList.noChatsMatch')}</Text>}
            {q.length >= 2 && (
              <View>
                <Text style={st.secHead}>{w('chat.ChatList.section.messages')}</Text>
                {found.busy && !found.results.length && <Text style={st.none}>{w('chat.ChatList.searching')}</Text>}
                {!found.busy && found.failed && (
                  <Text style={st.none}>
                    {found.limited ? w('chat.store.tooManySearches') : w('chat.ChatList.searchFailed')}
                  </Text>
                )}
                {!found.busy && !found.failed && !!found.q && !found.results.length && (
                  <Text style={st.none}>{w('chat.ChatList.noMessagesMatch')}</Text>
                )}
                {found.results.map(x => (
                  <Pressable
                    key={`${x.conversation}:${x.seq}`}
                    onPress={() => open({ id: x.conversation, title: x.title, seq: x.seq })}
                    style={({ pressed }) => [st.found, pressed && { backgroundColor: c.hover }]}
                  >
                    <View style={st.itemTop}>
                      <Text style={[st.itemTitle, { flex: 0, flexShrink: 1 }]} numberOfLines={1}>
                        {x.title}
                      </Text>
                      <Text style={st.small} numberOfLines={1}>
                        {x.fromName}
                      </Text>
                      <View style={{ flex: 1 }} />
                      <Text style={st.time}>{shortTime(x.at)}</Text>
                    </View>
                    <Snippet text={x.snippet} q={found.q} />
                  </Pressable>
                ))}
                {found.more && (
                  <Button
                    kind="ghost"
                    small
                    title={w('chat.ChatList.moreResults')}
                    onPress={found.loadMore}
                    style={{ alignSelf: 'center', marginTop: 8 }}
                  />
                )}
              </View>
            )}
            {!listed.length && !q && (
              <View style={st.emptyBox}>
                <Text style={[st.itemTitle, { textAlign: 'center' }]}>{w('chat.ChatList.noChatsYet')}</Text>
                <Suggest people={people.data} open={open} />
                {people.failed && (
                  <Button
                    kind="ghost"
                    small
                    title={w('chat.dialogs.retryLoadingContacts')}
                    onPress={people.refresh}
                    style={{ alignSelf: 'center', marginTop: 8 }}
                  />
                )}
                <Text style={[st.small, { textAlign: 'center', marginTop: 10 }]}>
                  {w('chat.ChatList.pressNewToMessageA')}
                </Text>
              </View>
            )}
          </View>
        }
      />
      <People
        visible={picking}
        close={() => setPicking(false)}
        open={(id, title) => {
          setPicking(false);
          open({ id, title });
        }}
      />
    </View>
  );
}

function Snippet({ text, q }: { text: string; q: string }) {
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return (
    <Text style={st.snippet} numberOfLines={2}>
      {at < 0 ? (
        text
      ) : (
        <>
          {text.slice(0, at)}
          <Text style={st.mark}>{text.slice(at, at + q.length)}</Text>
          {text.slice(at + q.length)}
        </>
      )}
    </Text>
  );
}

/** No chats yet: who to write to first (the own team's leader, then studio staff), one press each */
function Suggest({ people, open }: { people: Directory | null; open: (cv: { id: string; title: string }) => void }) {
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

/** New direct chat (website PeopleDialog): everyone this person may message, by team; own team first, then groups, staff, clients */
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
  const groups = useMemo(() => {
    if (!data) return [];
    const rank: Record<string, number> = { team: 1, org: 2, staff: 3, client: 4 };
    const needle = q.trim().toLowerCase();
    const map = new Map<string, { key: string; title: string; rank: number; data: { p: Person; lead: boolean }[] }>();
    const members = new Set(have);
    for (const p of data.people) {
      if (members.has(p.id)) continue;
      for (const g of p.groups) {
        const name =
          g.name ||
          (g.kind === 'client'
            ? w('chat.dialogs.clients')
            : g.kind === 'staff'
              ? w('chat.dialogs.staff')
              : w('chat.dialogs.otherTaskers'));
        if (needle && !p.name.toLowerCase().includes(needle) && !name.toLowerCase().includes(needle)) continue;
        if (!map.has(g.key))
          map.set(g.key, { key: g.key, title: name, rank: g.key === data.ownTeam ? 0 : rank[g.kind], data: [] });
        map.get(g.key)?.data.push({ p, lead: Boolean(g.lead) });
      }
    }
    const list = [...map.values()];
    for (const g of list) g.data.sort((a, b) => Number(b.lead) - Number(a.lead) || a.p.name.localeCompare(b.p.name));
    return list.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
  }, [data, q, have]);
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
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
        <KeyboardScreen>
          <View style={st.modalHead}>
            <Text style={st.modalTitle}>
              {invite
                ? w('chat.dialogs.addPeople')
                : grouping
                  ? w('chat.dialogs.newGroup')
                  : w('chat.ChatList.newMessage')}
            </Text>
            <Pressable onPress={close} style={st.close} accessibilityLabel={w('common.close')}>
              <Icon name="x" size={22} color={c.text2} />
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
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
                  {grouping && (
                    <View style={[st.tickBox, picked.includes(item.p.id) && st.tickOn]}>
                      {picked.includes(item.p.id) && <Icon name="check" size={14} color={c.onInk} />}
                    </View>
                  )}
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
  searchBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    alignItems: 'center',
    backgroundColor: c.surface,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingLeft: 12,
    backgroundColor: c.subtle,
    borderRadius: r,
    gap: 6,
  },
  search: { flex: 1, minHeight: 46, fontSize: fs.base, color: c.text, ...type(400) },
  newBtn: {
    width: 46,
    height: 46,
    borderRadius: r,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.act,
  },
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
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  role: {
    maxWidth: '30%',
    paddingHorizontal: 6,
    backgroundColor: c.subtle,
    borderRadius: 5,
    color: c.muted,
    fontSize: fs.xs,
    lineHeight: 16,
    ...type(400),
  },
  pin: { fontSize: 11 },
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
  preview: { flex: 1, color: c.muted, fontSize: fs.sm, marginTop: 5, ...type(400) },
  none: { paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: fs.sm, ...type(400) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  found: { paddingHorizontal: 16, paddingVertical: 8, gap: 2 },
  snippet: { color: c.text2, fontSize: fs.sm, ...type(400) },
  mark: { backgroundColor: c.act, color: c.actInk },
  emptyBox: { paddingVertical: 32, paddingHorizontal: 20 },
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
  tickBox: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: c.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: { backgroundColor: c.ink, borderColor: c.ink },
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
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 4,
    minHeight: 56,
  },
  modalTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(700) },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
