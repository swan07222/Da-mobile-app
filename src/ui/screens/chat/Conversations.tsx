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
import { useBadgeSync } from '../../../services/badges';
import { deletedMessages, forgetMessages, watchDeleted } from '../../../services/chat/deleted';
import { type Conv, conversationSections, peerOf, withoutChat, withoutDeleted } from '../../../services/chat/directory';
import { watchGone } from '../../../services/chat/membership';
import { t, w } from '../../../services/i18n';
import { Button, Chips, Empty, Icon } from '../../components';
import { c, fs, r, type } from '../../theme';
import { PushAsk } from '../account/PushAsk';
import { ConversationRow } from './ConversationRow';
import { isListed, loadConvs, loadPeople, roleTag, useLoad, usePins, useUnsent } from './conversationData';
import { FoundMessages } from './FoundMessages';
import { People } from './People';
import { Suggest } from './Suggest';
import { useSearch } from './useSearch';

const ONLINE_MS = 20000;

export function Conversations({
  me,
  client,
  open,
  onUnread,
}: {
  me: string;
  /** A client's account: they have deliveries, no tasks */
  client: boolean;
  open: (cv: { id: string; title: string; seq?: number }) => void;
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
  useBadgeSync('chat', focused && !!convs.failed, onUnread);
  const byId = useMemo(() => new Map(people.data?.people.map(p => [p.id, p])), [people.data]);
  const { pins, toggle } = usePins(me);
  const unsent = useUnsent();
  const [filter, setFilter] = useState('');
  const [view, setView] = useState<'all' | 'unread'>('all');
  const [picking, setPicking] = useState(false);
  const found = useSearch(filter);
  const q = filter.trim().toLowerCase();
  const listed = useMemo(
    () => withoutDeleted(convs.data?.conversations || [], deleted).filter(isListed),
    [convs.data, deleted],
  );
  useEffect(() => {
    if (convs.data) onUnread(convs.data.total ?? listed.reduce((n, x) => n + (x.unread || 0), 0));
  }, [convs.data, listed, onUnread]);

  const sections = useMemo(
    () => conversationSections(listed, people.data, byId, me, pins, q, view === 'unread'),
    [listed, people.data, byId, me, pins, q, view],
  );
  const unread = listed.filter(x => x.unread > 0).length;

  // Rows keep these two for the screen's life; the calls reach this render's state.
  const latest = useRef({ open, pins, toggle });
  latest.current = { open, pins, toggle };
  const openRow = useCallback((cv: Conv) => latest.current.open({ id: cv.id, title: cv.title }), []);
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
  const label = w('chat.ChatList.searchChats');
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={st.searchBar}>
        <View style={st.searchBox}>
          <Icon name="search" size={20} color={c.muted} />
          <TextInput
            cursorColor={c.ink}
            selectionColor={c.act}
            selectionHandleColor={c.ink}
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
          <Icon name="plus" size={22} color={c.actInk} />
        </Pressable>
      </View>
      {(unread > 0 || view === 'unread') && (
        <Chips
          items={[
            { key: 'all' as const, label: w('common.all') },
            { key: 'unread' as const, label: w('ui.Bell.unread'), n: unread },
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
        keyExtractor={x => x.id}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={convs.busy} onRefresh={convs.refresh} colors={[c.ink]} />}
        ListHeaderComponent={q ? undefined : <PushAsk client={client} />}
        renderSectionHeader={({ section }) => <Text style={st.secHead}>{section.title}</Text>}
        renderItem={({ item: cv, section }) => (
          <ConversationRow
            cv={cv}
            me={me}
            tag={roleTag(byId.get(peerOf(cv, me)))}
            draft={unsent.get(cv.id)?.draft}
            failed={unsent.get(cv.id)?.failed}
            pinned={section.key === 'pinned'}
            stacked={stacked}
            open={openRow}
            menu={pinMenu}
          />
        )}
        ListFooterComponent={
          <View style={{ paddingBottom: 24 }}>
            {!!q && !sections.length && <Text style={st.none}>{w('chat.ChatList.noChatsMatch')}</Text>}
            {!q && view === 'unread' && !sections.length && <Text style={st.none}>{t.nothingUnread}</Text>}
            {q.length >= 2 && <FoundMessages found={found} open={open} />}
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
                <Text style={[st.small, { textAlign: 'center', marginTop: 10 }]}>{t.messageSomeone}</Text>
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
    paddingBottom: 7,
    color: c.muted,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    ...type(650),
  },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  none: { paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: fs.sm, ...type(400) },
  emptyBox: { paddingVertical: 32, paddingHorizontal: 20 },
});
