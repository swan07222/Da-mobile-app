// The chat list and the notices, as the website shows them (website areas/chat/ChatList.tsx, ui/Bell.tsx, pages/notices.tsx):
// conversations in sections (pinned, my team, clients, others, direct) with a search over names and messages and a new
// direct chat; the bell's feed with its filters, grouped by project, read when opened; the group announcements to confirm.
import { preference, savePreference } from '../database';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useBadgeSync } from '../badges';
import { sessionId } from '../api';
import * as SecureStore from 'expo-secure-store';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, ApiError, errorText, post } from '../api';
import { fmtAgo, fmtMinute, fmtTimeFull, shortTime } from '../format';
import { t, w } from '../i18n';
import * as live from '../live';
import { c, fs, r, type } from '../theme';
import { Avatar, Badge, Button, Chips, Empty, Flash, Input, KeyboardScreen, Pill, Tabs } from '../ui';
import { Icon } from '../icons';

// ---------- chats

type Member = { id: string; name: string; photo: string; online?: boolean };
type Last = { seq: number; from: string; fromName?: string; at: string; text: string; file: string; voice?: boolean; recalled?: boolean; system?: string };
export type Conv = { id: string; type: string; title: string; initials: string; photo: string; members: Member[]; unread: number; last: Last | null; online?: boolean };
type Person = { id: string; name: string; initials: string; photo: string; roles: string; group: string; online?: boolean; groups: { key: string; kind: 'team' | 'org' | 'staff' | 'client'; name: string; lead?: boolean }[] };
type Directory = { people: Person[]; ownTeam: string };
type Found = { conversation: string; title: string; seq: number; from: string; fromName: string; at: string; snippet: string };
type Section = 'pinned' | 'team' | 'clients' | 'others' | 'direct';
const ORDER: Section[] = ['pinned', 'team', 'clients', 'others', 'direct'];

const peerOf = (cv: Conv, me: string) => cv.type === 'group' ? '' : (cv.members || []).find((m) => m.id !== me)?.id || '';
const roleTag = (p: Person | undefined) => (p ? p.roles.split(/, |、/)[0] || '' : '');
/** Project channels are not on the chat page (website chat store isListed) */
const isListed = (cv: Conv) => cv.type !== 'project';

export function systemLabel(kind: string) {
  if (kind === 'delivery') return w('chat.ChatList.systemDelivery');
  if (kind === 'approved') return w('chat.ChatList.systemApproved');
  if (kind === 'changes') return w('chat.ChatList.systemChanges');
  if (kind === 'call') return w('calls.chatCall');
  if (kind === 'call-missed') return w('calls.chatMissed');
  return w('chat.ChatList.systemNotice');
}
/** The line under the name: who wrote last and what */
function previewOf(last: Last | null, me: string) {
  if (!last) return { text: w('chat.ChatList.noMessagesYet'), none: true };
  const who = last.from === me ? `${w('chat.ChatList.you')}: ` : '';
  if (last.recalled) return { text: who + w('chat.ChatList.recalled'), none: true };
  if (last.system) return { text: who + systemLabel(last.system) };
  if (last.text) return { text: who + last.text.split('\n')[0] };
  if (last.voice) return { text: who + w('chat.Messages.voiceMessage'), icon: 'mic' as const };
  if (last.file) return { text: who + last.file, icon: 'clip' as const };
  return { text: who + w('chat.ChatList.shot') };
}

/** Pinned chats: the site keeps them per browser, the app per phone and account */
function usePins(me: string) {
  const key = `pins_${me.replace(/[^A-Za-z0-9._-]/g, '_')}`;
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => {
    let mounted = true;
    const session = sessionId();
    (async () => {
      const stored = preference('pins');
      const raw = stored ?? await SecureStore.getItemAsync(key);
      if (!mounted || session !== sessionId() || preference('pins') !== stored) return;
      const list = JSON.parse(raw || '[]');
      if (Array.isArray(list)) setPins(list.filter(x => typeof x === 'string'));
      if (stored == null && raw) {
        savePreference('pins', raw);
        await SecureStore.deleteItemAsync(key);
      }
    })().catch(() => {});
    return () => { mounted = false; };
  }, [key]);
  const toggle = (id: string) => {
    const next = pins.includes(id) ? pins.filter(x => x !== id) : [...pins, id];
    try { savePreference('pins', JSON.stringify(next)); setPins(next); }
    catch { Alert.alert(t.storageError); }
  };
  return { pins, toggle };
}

function useLoad<T>(load: () => Promise<T>, event?: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const refresh = useCallback(async (manual = true) => {
    const ticket = ++revision.current;
    if (manual) setBusy(true);
    try {
      const next = await load();
      if (ticket === revision.current) { setData(next); setFailed(false); }
    } catch { if (ticket === revision.current) setFailed(true); }
    finally { if (ticket === revision.current) setBusy(false); }
  }, [load]);
  useFocusEffect(useCallback(() => {
    refresh(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => refresh(false), 300); };
    const offOpen = live.onResync(soon);
    const offEvent = event && live.on(event, soon);
    return () => { revision.current++; offOpen(); if (offEvent) offEvent(); clearTimeout(timer); };
  }, [refresh, event]));
  return { data, failed, busy, refresh };
}

const loadConvs = () => api<{ conversations: Conv[]; total?: number }>('/chat/api/conversations');
const loadPeople = () => api<Directory>('/chat/api/people');

/** Message search (at least 2 characters), 300 ms after typing stops, 50 at a time */
function useSearch(q: string) {
  const [s, setS] = useState<{ q: string; results: Found[]; more: boolean; busy: boolean; failed: boolean; limited?: boolean }>({ q: '', results: [], more: false, busy: false, failed: false });
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setS({ q: '', results: [], more: false, busy: false, failed: false }); return; }
    const ctrl = new AbortController();
    setS({ q: query, results: [], more: false, busy: true, failed: false });
    const timer = setTimeout(() => {
      api<{ results: Found[]; more: boolean }>(`/chat/api/search?q=${encodeURIComponent(query)}`, { signal: ctrl.signal })
        .then((d) => { if (!ctrl.signal.aborted) setS({ q: query, results: d.results, more: d.more, busy: false, failed: false }); })
        .catch((e) => { if (!ctrl.signal.aborted) setS({ q: query, results: [], more: false, busy: false, failed: true, limited: e instanceof ApiError && e.status === 429 }); });
    }, 300);
    return () => { ctrl.abort(); clearTimeout(timer); };
  }, [q]);
  const more = () => {
    const { q: query, results: { length: offset } } = s;
    api<{ results: Found[]; more: boolean }>(`/chat/api/search?q=${encodeURIComponent(query)}&offset=${offset}`)
      .then((d) => setS((x) => (x.q === query && x.results.length === offset ? { ...x, results: [...x.results, ...d.results], more: d.more } : x)), () => {});
  };
  return { ...s, loadMore: more };
}

/** Opens (or makes) the direct chat with a person */
async function direct(id: string) {
  const d = await post<{ id: string }>('/chat/api/direct', { with: id });
  return d.id;
}

export function Conversations({ me, open, onUnread }: { me: string; open: (cv: { id: string; title: string; seq?: number }) => void; onUnread: (n: number) => void }) {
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

  const sections = useMemo(() => {
    const d = people.data;
    const map = new Map<Section, Conv[]>();
    for (const cv of listed.filter((x) => !q || x.title.toLowerCase().includes(q))) {
      let s: Section;
      if (pins.includes(cv.id)) s = 'pinned';
      else if (!d) s = 'direct';
      else {
        const p = byId.get(peerOf(cv, me));
        s = p && d.ownTeam && p.groups.some((g) => g.key === d.ownTeam) ? 'team' : p && p.groups.some((g) => g.kind === 'client') ? 'clients' : 'others';
      }
      if (!map.has(s)) map.set(s, []);
      map.get(s)!.push(cv);
    }
    map.get('pinned')?.sort((a, b) => pins.indexOf(a.id) - pins.indexOf(b.id));
    return ORDER.filter((s) => map.get(s)?.length).map((s) => ({ key: s, title: w(`chat.ChatList.section.${s}`), data: map.get(s)! }));
  }, [listed, people.data, byId, me, pins, q]);
  const role = (cv: Conv) => roleTag(byId.get(peerOf(cv, me)));

  const menu = (cv: Conv) => Alert.alert(cv.title, '', [
    { text: pins.includes(cv.id) ? w('chat.ChatList.unpin') : w('chat.ChatList.pin'), onPress: () => toggle(cv.id) },
    { text: t.cancel, style: 'cancel' },
  ]);

  if (!convs.data) return convs.failed ? <Empty title={t.network} action={t.retry} onAction={convs.refresh} /> : <Empty busy />;
  const label = w('chat.ChatList.searchChats');
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={st.searchBar}>
        <View style={st.searchBox}>
          <Icon name="search" size={20} color={c.muted} />
          <TextInput style={st.search} placeholder={label} accessibilityLabel={label} placeholderTextColor={c.faint} value={filter}
            onChangeText={setFilter} returnKeyType="search" autoCorrect={false} />
          {!!filter && <Pressable accessibilityRole="button" accessibilityLabel={w('common.clear')} style={st.close}
            onPress={() => setFilter('')}><Icon name="x" color={c.muted} /></Pressable>}
        </View>
        <Pressable style={({ pressed }) => [st.newBtn, pressed && { backgroundColor: c.actHover }]} onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel={w('chat.ChatList.newMessage')}>
          <Icon name="plus" size={22} color={c.ink} />
        </Pressable>
      </View>
      <SectionList
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        sections={sections}
        keyExtractor={(x) => x.id}
        stickySectionHeadersEnabled={false}
        refreshControl={<RefreshControl refreshing={convs.busy} onRefresh={convs.refresh} colors={[c.ink]} />}
        renderSectionHeader={({ section }) => <Text style={st.secHead}>{section.title}</Text>}
        renderItem={({ item: cv, section }) => {
          const pre = previewOf(cv.last, me);
          const tag = role(cv);
          return (
            <Pressable accessibilityRole="button" onPress={() => open({ id: cv.id, title: cv.title })} onLongPress={() => menu(cv)} style={({ pressed }) => [st.item, pressed && { backgroundColor: c.hover }]}>
              <Avatar id={peerOf(cv, me) || cv.id} name={cv.title} initials={cv.initials} photo={cv.photo} size={48} online={Boolean(cv.online)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={st.itemTop}>
                  <Text style={[st.itemTitle, cv.unread > 0 && type(700)]} numberOfLines={1}>{cv.title}</Text>
                  {!!tag && !stacked && <Text style={st.role} numberOfLines={1}>{tag}</Text>}
                  {section.key === 'pinned' && <Icon name="pin" size={13} color={c.muted} />}
                  <Text style={st.time}>{cv.last ? shortTime(cv.last.at) : ''}</Text>
                </View>
                {!!tag && stacked && <Text style={st.small}>{tag}</Text>}
                <View style={st.itemTop}>
                  {'icon' in pre && pre.icon && <Icon name={pre.icon} size={14} color={c.muted} />}
                  <Text style={[st.preview, cv.unread > 0 && { color: c.text }, pre.none && { color: c.faint, fontStyle: 'italic' }]} numberOfLines={stacked ? 2 : 1}>{pre.text}</Text>
                  <Badge n={cv.unread} />
                </View>
              </View>
            </Pressable>
          );
        }}
        ListFooterComponent={(
          <View style={{ paddingBottom: 24 }}>
            {!!q && !sections.length && <Text style={st.none}>{w('chat.ChatList.noChatsMatch')}</Text>}
            {q.length >= 2 && (
              <View>
                <Text style={st.secHead}>{w('chat.ChatList.section.messages')}</Text>
                {found.busy && !found.results.length && <Text style={st.none}>{w('chat.ChatList.searching')}</Text>}
                {!found.busy && found.failed && <Text style={st.none}>{found.limited ? w('chat.store.tooManySearches') : w('chat.ChatList.searchFailed')}</Text>}
                {!found.busy && !found.failed && !!found.q && !found.results.length && <Text style={st.none}>{w('chat.ChatList.noMessagesMatch')}</Text>}
                {found.results.map((x) => (
                  <Pressable key={`${x.conversation}:${x.seq}`} onPress={() => open({ id: x.conversation, title: x.title, seq: x.seq })} style={({ pressed }) => [st.found, pressed && { backgroundColor: c.hover }]}>
                    <View style={st.itemTop}>
                      <Text style={[st.itemTitle, { flex: 0, flexShrink: 1 }]} numberOfLines={1}>{x.title}</Text>
                      <Text style={st.small} numberOfLines={1}>{x.fromName}</Text>
                      <View style={{ flex: 1 }} />
                      <Text style={st.time}>{shortTime(x.at)}</Text>
                    </View>
                    <Snippet text={x.snippet} q={found.q} />
                  </Pressable>
                ))}
                {found.more && <Button kind="ghost" small title={w('chat.ChatList.moreResults')} onPress={found.loadMore} style={{ alignSelf: 'center', marginTop: 8 }} />}
              </View>
            )}
            {!listed.length && !q && (
              <View style={st.emptyBox}>
                <Text style={[st.itemTitle, { textAlign: 'center' }]}>{w('chat.ChatList.noChatsYet')}</Text>
                <Suggest people={people.data} open={open} />
                {people.failed && <Button kind="ghost" small title={w('chat.dialogs.retryLoadingContacts')} onPress={people.refresh} style={{ alignSelf: 'center', marginTop: 8 }} />}
                <Text style={[st.small, { textAlign: 'center', marginTop: 10 }]}>{w('chat.ChatList.pressNewToMessageA')}</Text>
              </View>
            )}
          </View>
        )}
      />
      <People visible={picking} close={() => setPicking(false)} open={(id, title) => { setPicking(false); open({ id, title }); }} />
    </View>
  );
}

function Snippet({ text, q }: { text: string; q: string }) {
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return (
    <Text style={st.snippet} numberOfLines={2}>
      {at < 0 ? text : <>{text.slice(0, at)}<Text style={st.mark}>{text.slice(at, at + q.length)}</Text>{text.slice(at + q.length)}</>}
    </Text>
  );
}

/** No chats yet: who to write to first (the own team's leader, then studio staff), one press each */
function Suggest({ people, open }: { people: Directory | null; open: (cv: { id: string; title: string }) => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  if (!people) return null;
  const has = (k: (g: Person['groups'][number]) => boolean) => people.people.filter((p) => p.groups.some(k));
  const list = [...has((g) => g.key === people.ownTeam && Boolean(g.lead)), ...has((g) => g.kind === 'staff')]
    .filter((p, i, all) => all.findIndex((x) => x.id === p.id) === i).slice(0, 3);
  if (!list.length) return null;
  const start = async (p: Person) => {
    if (busy) return;
    setBusy(p.id);
    setError('');
    try { open({ id: await direct(p.id), title: p.name }); } catch (e) { setError(errorText(e, t.network)); }
    setBusy('');
  };
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={[st.small, { marginBottom: 6 }]}>{w('chat.ChatList.suggestWho')}</Text>
      {list.map((p) => (
        <Pressable key={p.id} disabled={!!busy} onPress={() => start(p)} style={({ pressed }) => [st.suggest, pressed && { backgroundColor: c.hover }]}>
          <Avatar id={p.id} name={p.name} initials={p.initials} photo={p.photo} size={30} />
          <View style={{ flex: 1 }}>
            <Text style={st.itemTitle} numberOfLines={1}>{p.name}</Text>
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
export function People({ visible, close, open, invite, have = [] }: {
  visible: boolean; close: () => void; open: (id: string, title: string) => void; invite?: string; have?: string[];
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
    setQ(''); setError(''); setPicked([]); setName(''); setGrouping(Boolean(invite));
    loadPeople().then((d) => { setData(d); setFailed(false); }, () => setFailed(true));
  }, [visible]);
  const groups = useMemo(() => {
    if (!data) return [];
    const rank: Record<string, number> = { team: 1, org: 2, staff: 3, client: 4 };
    const needle = q.trim().toLowerCase();
    const map = new Map<string, { key: string; title: string; rank: number; data: { p: Person; lead: boolean }[] }>();
    for (const p of data.people) {
      if (have.includes(p.id)) continue;
      for (const g of p.groups) {
        const name = g.name || (g.kind === 'client' ? w('chat.dialogs.clients') : g.kind === 'staff' ? w('chat.dialogs.staff') : w('chat.dialogs.otherTaskers'));
        if (needle && !p.name.toLowerCase().includes(needle) && !name.toLowerCase().includes(needle)) continue;
        if (!map.has(g.key)) map.set(g.key, { key: g.key, title: name, rank: g.key === data.ownTeam ? 0 : rank[g.kind], data: [] });
        map.get(g.key)!.data.push({ p, lead: Boolean(g.lead) });
      }
    }
    const list = [...map.values()];
    for (const g of list) g.data.sort((a, b) => Number(b.lead) - Number(a.lead) || a.p.name.localeCompare(b.p.name));
    return list.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
  }, [data, q, have]);
  const tick = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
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
    } catch (e) { setError(errorText(e, t.network)); }
    setBusy('');
  }
  const pick = async (p: Person) => {
    if (grouping) { tick(p.id); return; }
    if (busy) return;
    setBusy(p.id);
    setError('');
    try { open(await direct(p.id), p.name); } catch (e) { setError(errorText(e, t.network)); }
    setBusy('');
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.surface }}>
        <KeyboardScreen>
        <View style={st.modalHead}>
          <Text style={st.modalTitle}>{invite ? w('chat.dialogs.addPeople') : grouping ? w('chat.dialogs.newGroup') : w('chat.ChatList.newMessage')}</Text>
          <Pressable onPress={close} style={st.close} accessibilityLabel={w('common.close')}><Icon name="x" size={22} color={c.text2} /></Pressable>
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
          {grouping && !invite && <Input placeholder={w('chat.dialogs.groupName')} value={name} onChangeText={setName} maxLength={60} style={{ marginBottom: 8 }} />}
          <Input placeholder={w('chat.dialogs.searchTeamsOrNames')} value={q} onChangeText={setQ} autoFocus={!grouping} />
          {!grouping && data && data.people.length >= 2 && (
            <Button kind="ghost" small icon="users" title={w('chat.dialogs.newGroup')} onPress={() => { setGrouping(true); setError(''); }} style={{ alignSelf: 'flex-start', marginTop: 8 }} />
          )}
          {grouping && !invite && <Text style={[st.small, { marginTop: 6 }]}>{w('chat.dialogs.groupPickHint')}</Text>}
        </View>
        {!!error && <View style={{ paddingHorizontal: 16 }}><Flash kind="bad" text={error} /></View>}
        {!data ? (failed ? <Empty title={t.network} action={t.retry} onAction={() => loadPeople().then(setData, () => {})} /> : <Empty busy />) : (
          <SectionList sections={groups} keyExtractor={(x, i) => `${x.p.id}:${i}`} stickySectionHeadersEnabled
            renderSectionHeader={({ section }) => <Text style={[st.secHead, { backgroundColor: c.surface }]}>{section.title}</Text>}
            ListEmptyComponent={<Text style={st.none}>{data.people.length ? w('chat.dialogs.noOneMatchesThatName') : w('chat.dialogs.noOneElseHasAn')}</Text>}
            renderItem={({ item }) => (
              <Pressable onPress={() => pick(item.p)} style={({ pressed }) => [st.item, pressed && { backgroundColor: c.hover }]}>
                <Avatar id={item.p.id} name={item.p.name} initials={item.p.initials} photo={item.p.photo} size={36} online={item.p.online} />
                <View style={{ flex: 1 }}>
                  <Text style={st.itemTitle} numberOfLines={1}>{item.p.name}</Text>
                  <Text style={st.small} numberOfLines={1}>{[item.lead ? w('chat.dialogs.teamLeader') : '', item.p.roles, item.p.group].filter(Boolean).join(' · ')}</Text>
                </View>
                {busy === item.p.id && <ActivityIndicator color={c.ink} size="small" />}
                {grouping && <View style={[st.tickBox, picked.includes(item.p.id) && st.tickOn]}>{picked.includes(item.p.id) && <Icon name="check" size={14} color={c.onInk} />}</View>}
              </Pressable>
            )} />
        )}
        {grouping && (
          <View style={st.groupFoot}>
            <Text style={[st.small, { flex: 1 }]}>{w('chat.dialogs.groupPicked', { n: picked.length })}</Text>
            {!invite && <Button kind="ghost" small title={t.cancel} onPress={() => { setGrouping(false); setPicked([]); }} />}
            <Button small title={invite ? w('chat.dialogs.add') : w('chat.dialogs.createGroup')} busy={busy === 'group'} disabled={!ready} onPress={makeGroup} />
          </View>
        )}
        </KeyboardScreen>
      </SafeAreaView>
    </Modal>
  );
}

// ---------- notices

type NoticeItem = { id: string; at: string; kind: string; text: string; what: string; code: string; note: string; url: string; projectId: string; projectTitle: string; read: boolean };
const FILTERS: Record<string, string> = {
  all: '',
  submitted: 'submitted',
  released: 'released,abandoned,final-abandoned,claim-expired,fix-expired,voided,deleted',
  reviews: 'review,team-review,appealed,upload-refused,sample-passed,sample-failed',
  client: 'client-approved,client-changes,client-return,delivered',
};
type FilterKey = keyof typeof FILTERS;

/** The bell's list, and (for everyone but clients) the group announcements beside it */
export function Notices({ openPath, announcements, onUnread }: { openPath: (path: string) => void; announcements: boolean; onUnread: (n: number) => void }) {
  const [sec, setSec] = useState<'feed' | 'board'>('feed');
  const focused = useIsFocused();
  useBadgeSync('notice', focused && announcements && sec === 'board', onUnread);
  return (
    <View style={{ flex: 1 }}>
      {announcements && (
        <Tabs items={[{ key: 'feed' as const, label: w('ui.Bell.title') }, { key: 'board' as const, label: w('ui.Bell.announcements') }]} value={sec} onChange={setSec} />
      )}
      {sec === 'feed' || !announcements ? <Feed openPath={openPath} onUnread={onUnread} /> : <Board />}
    </View>
  );
}

function Feed({ openPath, onUnread }: { openPath: (path: string) => void; onUnread: (n: number) => void }) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [items, setItems] = useState<NoticeItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [more, setMore] = useState(false);
  const turn = useRef(0);
  const seen = useRef(false);
  const loadedFilter = useRef<FilterKey | null>(null);
  const focused = useIsFocused();
  useBadgeSync('notice', focused && state === 'failed', onUnread);

  const load = useCallback(async (how: 'first' | 'more' | 'refresh', f: FilterKey, list: NoticeItem[]) => {
    const mine = ++turn.current;
    const kind = FILTERS[f];
    const before = how === 'more' && list.length ? list[list.length - 1].id : '';
    if (how === 'first') setState('loading');
    if (how === 'more') setMore(true);
    try {
      const d = await api<{ items: NoticeItem[]; unread: number; hasMore: boolean }>(`/notices/api?limit=30${kind ? `&kind=${kind}` : ''}${before ? `&before=${before}` : ''}`);
      if (mine !== turn.current) return;
      loadedFilter.current = f;
      if (how === 'refresh') {
        const fresh = new Set(d.items.map((n) => n.id));
        const tail = list.filter((n) => !fresh.has(n.id));
        setItems([...d.items, ...tail]);
        if (!tail.length) setHasMore(d.hasMore);
      } else {
        const existing = new Set(list.map(n => n.id));
        setItems(how === 'more' ? [...list, ...d.items.filter(n => !existing.has(n.id))] : d.items);
        setHasMore(d.hasMore);
      }
      setUnread(d.unread);
      onUnread(d.unread);
      setState('ready');
      // opening the list is reading it (the site's bell panel): the count goes to 0, the dots stay while it is open
      if (d.unread && !seen.current) {
        seen.current = true;
        setUnread(0); onUnread(0);
        post<{ unread: number }>('/notices/api/read', { all: true }).then((x) => {
          if (mine === turn.current) { setUnread(x.unread); onUnread(x.unread); }
        }, () => {
          if (mine === turn.current) { seen.current = false; setUnread(d.unread); onUnread(d.unread); }
        });
      }
    } catch {
      if (mine === turn.current && how === 'first') setState('failed');
    }
    if (mine === turn.current) setMore(false);
  }, [onUnread]);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  useFocusEffect(useCallback(() => {
    const refresh = () => {
      seen.current = false;
      if (loadedFilter.current === filter && itemsRef.current.length) load('refresh', filter, itemsRef.current);
      else load('first', filter, []);
    };
    refresh();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 300); };
    const offs = [live.on('notice', soon), live.onResync(soon)];
    return () => { turn.current++; offs.forEach((f) => f()); clearTimeout(timer); };
  }, [filter, load]));

  const readAll = () => {
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    setUnread(0); onUnread(0);
    post<{ unread: number }>('/notices/api/read', { all: true }).then((d) => { setUnread(d.unread); onUnread(d.unread); }, () => {});
  };
  const press = (n: NoticeItem) => {
    if (!n.read) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      post('/notices/api/read', { ids: [n.id] }).catch(() => {});
    }
    if (n.url) openPath(n.url);
  };
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; title: string; data: NoticeItem[] }>();
    for (const n of items) {
      const key = n.projectId || '-';
      if (!map.has(key)) map.set(key, { key, title: n.projectTitle || w('ui.Bell.otherNotices'), data: [] });
      map.get(key)!.data.push(n);
    }
    return [...map.values()];
  }, [items]);

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={st.tools}>
        <Chips<FilterKey> items={(Object.keys(FILTERS) as FilterKey[]).map((k) => ({ key: k, label: w(`ui.Bell.filter.${k}`) }))} value={filter} onChange={setFilter} style={{ paddingHorizontal: 12 }} />
        <Pressable disabled={!unread && !items.some((n) => !n.read)} onPress={readAll} style={st.allBtn} accessibilityRole="button">
          {({ pressed }) => <Text style={[st.all, (!unread && !items.some((n) => !n.read)) && { color: c.faint }, pressed && { opacity: 0.6 }]}>{w('ui.Bell.markAllRead')}</Text>}
        </Pressable>
      </View>
      {state === 'loading' ? <Empty busy text={w('ui.Bell.loading')} /> : state === 'failed' ? (
        <Empty plain text={w('ui.Bell.couldNotLoad')} action={w('ui.Bell.tryAgain')} onAction={() => load('first', filter, [])} />
      ) : (
        <SectionList sections={groups} keyExtractor={(n) => n.id} stickySectionHeadersEnabled
          refreshControl={<RefreshControl refreshing={false} onRefresh={() => load('first', filter, [])} colors={[c.ink]} />}
          ListEmptyComponent={<Text style={st.ntEmpty}>{filter === 'all' ? w('ui.Bell.nothingYet') : w('ui.Bell.nothingOfThisKind')}</Text>}
          renderSectionHeader={({ section }) => <Text style={st.ntGroup}>{section.title}</Text>}
          renderItem={({ item: n }) => (
            <Pressable onPress={() => press(n)} accessibilityRole="button" style={({ pressed }) => [st.nt, !n.read && { backgroundColor: '#fffbed' }, pressed && { backgroundColor: c.subtle }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {!n.read && <View style={st.dot} accessibilityLabel={w('ui.Bell.unread')} />}
                <Text style={st.ntWhat} numberOfLines={2}>
                  <Text style={!n.read ? type(700) : type(600)}>{n.what || n.text}</Text>{n.code ? ` · ${n.code}` : ''}
                </Text>
              </View>
              {!!n.note && <Text style={st.ntNote} numberOfLines={2}>{n.note}</Text>}
              <Text style={st.time}>{fmtAgo(n.at) || fmtMinute(n.at)}</Text>
            </Pressable>
          )}
          ListFooterComponent={hasMore ? (
            <Button kind="ghost" small busy={more} title={w('ui.Bell.loadMore')} onPress={() => load('more', filter, items)} style={{ alignSelf: 'center', marginVertical: 12 }} />
          ) : <View style={{ height: 16 }} />} />
      )}
    </View>
  );
}

type Announcement = { id: string; title: string; body: string; at: string; by: string; audience: string; teams: string[]; withdrawn: boolean; canAck: boolean; ackedAt: string | null; ackedBy: string | null };

/** The group announcements (website /notices): search, how many wait for this person, and Confirm for my group */
function Board() {
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  const [rows, setRows] = useState<Announcement[] | null>(null);
  const [openCount, setOpenCount] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const load = useCallback(async (query = asked) => {
    try {
      const d = await api<{ props: { rows: Announcement[]; openCount: number } }>(`/notices${query ? `?q=${encodeURIComponent(query)}` : ''}`, { headers: { 'X-M3D-Page': '1' } });
      setRows(d.props.rows || []);
      setOpenCount(Number(d.props.openCount) || 0);
      setFailed(false);
    } catch { setFailed(true); }
  }, [asked]);
  useFocusEffect(useCallback(() => {
    load();
    const off = live.on('notice', () => load());
    const offOpen = live.on('open', () => load());
    return () => { off(); offOpen(); };
  }, [load]));
  const ack = async (n: Announcement) => {
    setBusy(n.id);
    setMsg(null);
    try {
      await post(`/notices/${encodeURIComponent(n.id)}/ack.json`);
      setMsg({ text: w('page.notices.acked') });
      await load();
    } catch (e) { setMsg({ text: errorText(e, t.network), bad: true }); }
    setBusy('');
  };
  const search = (query: string) => { setRows(null); if (query === asked) load(); else setAsked(query); };
  if (!rows) return failed ? <Empty title={t.network} action={t.retry} onAction={() => load()} /> : <Empty busy />;
  return (
    <FlatList data={rows} keyExtractor={(n) => n.id}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => load()} colors={[c.ink]} />}
      ListHeaderComponent={(
        <View style={{ padding: 16, paddingBottom: 4 }}>
          <Text style={st.lead}>{w('page.notices.lead')}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <View style={{ flex: 1 }}><Input placeholder={w('page.notices.searchPlaceholder')} value={q} onChangeText={setQ} returnKeyType="search" onSubmitEditing={() => search(q.trim())} /></View>
            <Button kind="ghost" title={w('common.search')} onPress={() => search(q.trim())} style={{ minHeight: 48 }} />
          </View>
          {!!asked && <Button kind="link" small title={w('page.notices.clearSearch')} onPress={() => { setQ(''); search(''); }} style={{ alignSelf: 'flex-start', marginTop: 4 }} />}
          {openCount > 0 && <View style={{ marginTop: 12 }}><Flash kind="warn" text={w('page.notices.waitingForYourConfirm', { n: openCount })} /></View>}
          {!!msg && <View style={{ marginTop: 12 }}><Flash kind={msg.bad ? 'bad' : 'ok'} text={msg.text} /></View>}
        </View>
      )}
      ListEmptyComponent={<Empty text={asked ? w('page.notices.nothingMatches') : w('page.notices.noAnnouncements')} />}
      renderItem={({ item: n }) => {
        const shown = opened.includes(n.id);
        const pill = n.withdrawn ? <Pill tone="closed" text={w('page.notices.withdrawn')} />
          : n.ackedAt ? <Pill tone="info" text={w('page.notices.confirmed')} />
            : n.canAck ? <Pill tone="act" text={w('page.notices.needsConfirm')} /> : null;
        return (
          <View style={st.nb}>
            <Pressable onPress={() => setOpened((x) => (shown ? x.filter((y) => y !== n.id) : [...x, n.id]))} style={st.nbSum} accessibilityRole="button" accessibilityState={{ expanded: shown }}>
              <Text style={st.nbArrow}>{shown ? '▾' : '▸'}</Text>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={st.nbTitle}>{n.title}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <Text style={st.time}>{fmtTimeFull(n.at)}</Text>
                  {pill}
                </View>
              </View>
            </Pressable>
            {shown && (
              <View style={st.nbBody}>
                <Text selectable style={st.body}>{n.body}</Text>
                <Text style={[st.small, { marginTop: 10 }]}>
                  {[n.by || '—', n.audience === 'all' ? w('page.notices.everyone') : (n.teams || []).join(' · '), n.ackedAt ? w('page.notices.confirmedBy', { name: n.ackedBy || '—', at: fmtTimeFull(n.ackedAt) }) : ''].filter(Boolean).join('  ·  ')}
                </Text>
                {n.canAck && !n.withdrawn && <Button title={w('page.notices.confirmForMyGroup')} busy={busy === n.id} onPress={() => ack(n)} style={{ marginTop: 12, alignSelf: 'flex-start' }} />}
              </View>
            )}
          </View>
        );
      }} />
  );
}

const st = StyleSheet.create({
  searchBar: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6, alignItems: 'center', backgroundColor: c.surface },
  searchBox: { flexDirection: 'row', alignItems: 'center', flex: 1, paddingLeft: 12, backgroundColor: c.subtle, borderRadius: r, gap: 6 },
  search: { flex: 1, minHeight: 46, fontSize: fs.base, color: c.text, ...type(400) },
  newBtn: { width: 46, height: 46, borderRadius: r, alignItems: 'center', justifyContent: 'center', backgroundColor: c.act },
  plus: { fontSize: 20, color: c.ink, ...type(600) },
  secHead: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, color: c.muted, fontSize: 13, letterSpacing: 0.2, ...type(650) },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  role: { maxWidth: '30%', paddingHorizontal: 6, backgroundColor: c.subtle, borderRadius: 5, color: c.muted, fontSize: fs.xs, lineHeight: 16, ...type(400) },
  pin: { fontSize: 11 },
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
  preview: { flex: 1, color: c.muted, fontSize: fs.sm, marginTop: 5, ...type(400) },
  none: { paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: fs.sm, ...type(400) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  found: { paddingHorizontal: 16, paddingVertical: 8, gap: 2 },
  snippet: { color: c.text2, fontSize: fs.sm, ...type(400) },
  mark: { backgroundColor: c.act, color: c.actInk },
  emptyBox: { paddingVertical: 32, paddingHorizontal: 20 },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderWidth: 1, borderColor: c.line, borderRadius: r, backgroundColor: c.surface, marginBottom: 6 },
  tickBox: { width: 24, height: 24, borderRadius: 4, borderWidth: 1, borderColor: c.lineStrong, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: c.ink, borderColor: c.ink },
  tickMark: { color: c.onInk, fontSize: 14, ...type(700) },
  groupFoot: { flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 16, paddingRight: 4, minHeight: 56 },
  modalTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(700) },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  tools: { borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: c.surface },
  allBtn: { alignSelf: 'flex-end', paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  all: { color: c.ink, fontSize: fs.xs, ...type(600) },
  ntGroup: { paddingHorizontal: 16, paddingVertical: 9, backgroundColor: c.subtle, color: c.muted, fontSize: fs.xs, letterSpacing: 0.2, ...type(650) },
  ntEmpty: { padding: 16, color: c.muted, fontSize: fs.sm, ...type(400) },
  nt: { minHeight: 64, paddingVertical: 14, paddingLeft: 28, paddingRight: 16, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line },
  dot: { position: 'absolute', left: -14, width: 7, height: 7, borderRadius: 4, backgroundColor: c.ink },
  ntWhat: { flex: 1, fontSize: fs.base, color: c.text, ...type(400) },
  ntNote: { fontSize: fs.sm, color: c.text2, ...type(400) },
  lead: { fontSize: fs.sm, color: c.muted, lineHeight: 19, ...type(400) },
  nb: { marginHorizontal: 16, marginBottom: 8, borderWidth: 1, borderColor: c.line, borderRadius: r, backgroundColor: c.surface },
  nbSum: { flexDirection: 'row', gap: 8, padding: 14 },
  nbArrow: { width: 14, color: c.muted, fontSize: fs.sm, marginTop: 1 },
  nbTitle: { fontSize: fs.base, color: c.text, ...type(600) },
  nbBody: { paddingHorizontal: 14, paddingBottom: 14, paddingTop: 2, marginLeft: 22 },
  body: { fontSize: fs.base, color: c.text, lineHeight: 21, ...type(400) },
});
