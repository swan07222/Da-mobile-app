import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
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
import { type Conv, conversationSections, peerOf } from '../../../services/chat/directory';
import { shortTime } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Button, Empty, Icon } from '../../components';
import { c, fs, r, type } from '../../theme';
import { ConversationRow } from './ConversationRow';
import { isListed, loadConvs, loadPeople, roleTag, useLoad, usePins, useSearch, useUnsent } from './conversationData';
import { People } from './People';
import { Suggest } from './Suggest';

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
  const unsent = useUnsent();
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
    return convs.failed ? <Empty title={t.network} action={t.retry} onAction={convs.refresh} /> : <Empty busy />;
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
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  none: { paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: fs.sm, ...type(400) },
  found: { paddingHorizontal: 16, paddingVertical: 8, gap: 2 },
  snippet: { color: c.text2, fontSize: fs.sm, ...type(400) },
  mark: { backgroundColor: c.act, color: c.actInk },
  emptyBox: { paddingVertical: 32, paddingHorizontal: 20 },
});
