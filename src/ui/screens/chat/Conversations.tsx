import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useChatBadge } from '../../../services/badges';
import { deletedMessages, forgetMessages, watchDeleted } from '../../../services/chat/deleted';
import {
  type Conv,
  conversationSections,
  type FoundPerson,
  foundPeople,
  type Person,
  peerOf,
  withoutChat,
  withoutDeleted,
} from '../../../services/chat/directory';
import { watchGone } from '../../../services/chat/membership';
import { t, w } from '../../../services/i18n';
import { Button, Chips, Empty, Flash, Icon, typing } from '../../components';
import { c, fs, r, type } from '../../theme';
import { PushAsk } from '../account/PushAsk';
import { ConversationRow } from './ConversationRow';
import { direct, isListed, loadConvs, loadPeople, roleTag, useLoad, usePins, useUnsent } from './conversationData';
import { People } from './People';
import { PersonRow } from './PersonRow';
import { Suggest } from './Suggest';
import { useAccountName } from './useAccountName';
import { useAct } from './useAct';

const ONLINE_MS = 20000;
/** A chat, or somebody the search found to write to */
type Row = Conv | FoundPerson;

export function Conversations({
  me,
  client,
  open,
  onUnread,
}: {
  me: string;
  /** A client's account: they have deliveries, no tasks */
  client: boolean;
  open: (cv: { id: string; title: string }) => void;
  onUnread: (n: number) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 345;
  const convs = useLoad(loadConvs, 'chat', 'chats');
  const { edit, refresh } = convs;
  useEffect(() => watchGone(id => edit(list => withoutChat(list, id))), [edit]);
  const deleted = useSyncExternalStore(watchDeleted, deletedMessages);
  // A phone that was away hears here what was deleted meanwhile
  useEffect(() => {
    for (const cv of convs.data?.conversations ?? []) forgetMessages(cv.id, cv.deleted);
  }, [convs.data]);
  const people = useLoad(loadPeople, undefined, 'people');
  const focused = useIsFocused();
  // Nothing says that somebody came or left: while the list is looked at, it is asked for who is online now
  useEffect(() => {
    if (!focused) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void refresh(false);
    }, ONLINE_MS);
    return () => clearInterval(timer);
  }, [focused, refresh]);
  useChatBadge(focused && !!convs.failed, onUnread);
  const byId = useMemo(() => new Map(people.data?.people.map(p => [p.id, p])), [people.data]);
  const { pins, toggle } = usePins(me);
  const unsent = useUnsent();
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'all' | 'unread'>('all');
  const [picking, setPicking] = useState(false);
  const words = filter.trim();
  const q = words.toLowerCase();
  const byAccount = useAccountName(words);
  const writing = useAct();
  const listed = useMemo(
    () => withoutDeleted(convs.data?.conversations || [], deleted).filter(isListed),
    [convs.data, deleted],
  );
  useEffect(() => {
    if (convs.data) onUnread(convs.data.total ?? listed.reduce((n, x) => n + (x.unread || 0), 0));
  }, [convs.data, listed, onUnread]);

  const chats = useMemo(
    () => conversationSections(listed, people.data, byId, me, pins, q, !q && view === 'unread'),
    [listed, people.data, byId, me, pins, q, view],
  );
  // besides the chats, the teams and people one can write to: also who has no chat yet
  const sections = useMemo((): { key: string; title: string; data: Row[] }[] => {
    if (!q || !people.data) return chats;
    const shown = new Set(chats.flatMap(x => x.data.map(cv => peerOf(cv, me))));
    return [...chats, ...foundPeople(people.data, words, shown, byAccount.id)];
  }, [chats, people.data, me, q, words, byAccount.id]);
  // somebody who joined after the list was read: the site knows them, so it is read again
  const { refresh: readPeople } = people;
  const joined = byAccount.id !== '' && !!people.data && !byId.has(byAccount.id);
  useEffect(() => {
    if (joined) void readPeople(false);
  }, [joined, readPeople]);
  const unread = listed.filter(x => x.unread > 0).length;

  // Rows keep these two for the screen's life; the calls reach this render's state.
  const latest = useRef({ open, pins, toggle });
  latest.current = { open, pins, toggle };
  const openRow = useCallback((cv: Conv) => latest.current.open({ id: cv.id, title: cv.title }), []);
  const write = (p: Person) =>
    void writing.act(p.id, async () => {
      const id = await direct(p.id);
      setFilter('');
      open({ id, title: p.name });
    });
  const pinMenu = useCallback((cv: Conv) => {
    const { pins, toggle } = latest.current;
    const text = pins.includes(cv.id) ? w('chat.ChatList.unpin') : w('chat.ChatList.pin');
    Alert.alert(cv.title, '', [
      { text, onPress: () => toggle(cv.id) },
      { text: t.cancel, style: 'cancel' },
    ]);
  }, []);

  if (!convs.data)
    return convs.failed ? <Empty title={convs.failed} action={t.retry} onAction={convs.refresh} /> : <Empty busy />;
  const label = w('chat.dialogs.searchTeamsOrNames');
  const looking = byAccount.busy || (!people.data && !people.failed);
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={st.searchBar}>
        <View style={st.searchBox}>
          <Icon name="search" size={20} color={c.muted} />
          <TextInput
            {...typing}
            style={st.search}
            placeholder={label}
            accessibilityLabel={label}
            placeholderTextColor={c.faint}
            value={filter}
            onChangeText={setFilter}
            // (the answer is used again for a minute: services/online.ts)
            onFocus={() => void readPeople(false)}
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
      </View>
      {!q && (unread > 0 || view === 'unread') && (
        <Chips
          items={[
            { key: 'all' as const, label: w('common.all') },
            { key: 'unread' as const, label: w('ui.Bell.unread'), waiting: unread },
          ]}
          value={view}
          onChange={setView}
          style={{ paddingVertical: 6 }}
        />
      )}
      <SectionList
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        sections={sections}
        keyExtractor={x => ('p' in x ? `with:${x.p.id}` : x.id)}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={convs.busy} onRefresh={convs.refresh} colors={[c.ink]} />}
        ListHeaderComponent={
          q ? undefined : (
            <>
              {(people.data?.people.length ?? 2) >= 2 && <NewGroup onPress={() => setPicking(true)} />}
              <PushAsk client={client} />
            </>
          )
        }
        renderSectionHeader={({ section }) => <Text style={st.secHead}>{section.title}</Text>}
        renderItem={({ item, section }) =>
          'p' in item ? (
            <PersonRow
              p={item.p}
              lead={item.lead}
              busy={writing.busy === item.p.id}
              onPress={() => !writing.busy && write(item.p)}
            />
          ) : (
            <ConversationRow
              cv={item}
              me={me}
              tag={roleTag(byId.get(peerOf(item, me)))}
              draft={unsent.get(item.id)?.draft}
              failed={unsent.get(item.id)?.failed}
              pinned={section.key === 'pinned'}
              stacked={stacked}
              open={openRow}
              menu={pinMenu}
            />
          )
        }
        ListFooterComponent={
          <View style={{ paddingBottom: 24 }}>
            {!!q && looking && <Text style={st.none}>{w('chat.ChatList.searching')}</Text>}
            {!!q && !looking && !people.failed && !byAccount.error && !sections.length && (
              <Text style={st.none}>{w('chat.dialogs.noOneMatchesThatName')}</Text>
            )}
            {!!q &&
              [people.failed, byAccount.error, writing.error].filter(Boolean).map(text => (
                <View key={text} style={{ paddingHorizontal: 16, paddingTop: 10 }}>
                  <Flash kind="bad" text={text} />
                </View>
              ))}
            {!!people.failed && (!!q || !listed.length) && (
              <Button
                kind="ghost"
                small
                title={w('chat.dialogs.retryLoadingContacts')}
                onPress={() => void readPeople()}
                style={{ alignSelf: 'center', marginTop: 10 }}
              />
            )}
            {!q && view === 'unread' && !sections.length && <Text style={st.none}>{t.nothingUnread}</Text>}
            {!listed.length && !q && (
              <View style={st.emptyBox}>
                <Text style={[st.itemTitle, { textAlign: 'center' }]}>{w('chat.ChatList.noChatsYet')}</Text>
                <Suggest people={people.data} open={open} />
                <Text style={[st.small, { textAlign: 'center', marginTop: 10 }]}>
                  {w('chat.ChatList.searchToMessage')}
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

/** The first row of the list: opens the picker for a new group */
function NewGroup({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [st.newGroup, pressed && { backgroundColor: c.hover }]}
    >
      <View style={st.newGroupIcon}>
        <Icon name="users" size={19} color={c.actInk} />
      </View>
      <Text style={st.itemTitle}>{w('chat.dialogs.newGroup')}</Text>
      <Icon name="chevron" size={16} color={c.muted} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    alignItems: 'center',
    backgroundColor: c.surface,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingLeft: 12,
    backgroundColor: c.bg,
    borderRadius: r,
    gap: 6,
  },
  search: { flex: 1, minHeight: 46, fontSize: fs.base, color: c.text, ...type(400) },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  newGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  newGroupIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.act,
  },
  secHead: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 7,
    color: c.muted,
    fontSize: fs.xs,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    ...type(650),
  },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  none: { paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: fs.sm, ...type(400) },
  emptyBox: { paddingVertical: 32, paddingHorizontal: 20 },
});
