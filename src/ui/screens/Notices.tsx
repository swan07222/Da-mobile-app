import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useBadgeSync } from '../../services/badges';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { api, errorText, post } from '../../services/api';
import { fmtAgo, fmtMinute, fmtTimeFull } from '../../services/format';
import { t, w } from '../../services/i18n';
import * as live from '../../services/live';
import { c, fs, r, type } from '../theme';
import { Button, Chips, Empty, Flash, Input, Pill, Tabs } from '../components';

type NoticeItem = {
  id: string;
  at: string;
  kind: string;
  text: string;
  what: string;
  code: string;
  note: string;
  url: string;
  projectId: string;
  projectTitle: string;
  read: boolean;
};
const FILTERS = {
  all: '',
  submitted: 'submitted',
  released: 'released,abandoned,final-abandoned,claim-expired,fix-expired,voided,deleted',
  reviews: 'review,team-review,appealed,upload-refused,sample-passed,sample-failed',
  client: 'client-approved,client-changes,client-return,delivered',
};
type FilterKey = keyof typeof FILTERS;

/** The bell's list, and (for everyone but clients) the group announcements beside it */
export function Notices({
  openPath,
  announcements,
  onUnread,
}: {
  openPath: (path: string) => void;
  announcements: boolean;
  onUnread: (n: number) => void;
}) {
  const [sec, setSec] = useState<'feed' | 'board'>('feed');
  const focused = useIsFocused();
  useBadgeSync('notice', focused && announcements && sec === 'board', onUnread);
  return (
    <View style={{ flex: 1 }}>
      {announcements && (
        <Tabs
          items={[
            { key: 'feed' as const, label: w('ui.Bell.title') },
            { key: 'board' as const, label: w('ui.Bell.announcements') },
          ]}
          value={sec}
          onChange={setSec}
        />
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

  const load = useCallback(
    async (how: 'first' | 'more' | 'refresh', f: FilterKey, list: NoticeItem[]) => {
      const mine = ++turn.current;
      const kind = FILTERS[f];
      const before = how === 'more' && list.length ? list[list.length - 1].id : '';
      if (how === 'first') setState('loading');
      if (how === 'more') setMore(true);
      try {
        const d = await api<{ items: NoticeItem[]; unread: number; hasMore: boolean }>(
          `/notices/api?limit=30${kind ? `&kind=${kind}` : ''}${before ? `&before=${before}` : ''}`,
        );
        if (mine !== turn.current) return;
        loadedFilter.current = f;
        if (how === 'refresh') {
          const fresh = new Set(d.items.map(n => n.id));
          const tail = list.filter(n => !fresh.has(n.id));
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
          setUnread(0);
          onUnread(0);
          post<{ unread: number }>('/notices/api/read', { all: true }).then(
            x => {
              if (mine === turn.current) {
                setUnread(x.unread);
                onUnread(x.unread);
              }
            },
            () => {
              if (mine === turn.current) {
                seen.current = false;
                setUnread(d.unread);
                onUnread(d.unread);
              }
            },
          );
        }
      } catch {
        if (mine === turn.current && how === 'first') setState('failed');
      }
      if (mine === turn.current) setMore(false);
    },
    [onUnread],
  );

  const itemsRef = useRef(items);
  itemsRef.current = items;
  useFocusEffect(
    useCallback(() => {
      const refresh = () => {
        seen.current = false;
        if (loadedFilter.current === filter && itemsRef.current.length) load('refresh', filter, itemsRef.current);
        else load('first', filter, []);
      };
      refresh();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(refresh, 300);
      };
      const offs = [live.on('notice', soon), live.onResync(soon)];
      return () => {
        turn.current++;
        offs.forEach(f => {
          f();
        });
        clearTimeout(timer);
      };
    }, [filter, load]),
  );

  const readAll = () => {
    setItems(list => list.map(n => ({ ...n, read: true })));
    setUnread(0);
    onUnread(0);
    post<{ unread: number }>('/notices/api/read', { all: true }).then(
      d => {
        setUnread(d.unread);
        onUnread(d.unread);
      },
      () => {},
    );
  };
  const press = (n: NoticeItem) => {
    if (!n.read) {
      setItems(list => list.map(x => (x.id === n.id ? { ...x, read: true } : x)));
      post('/notices/api/read', { ids: [n.id] }).catch(() => {});
    }
    if (n.url) openPath(n.url);
  };
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; title: string; data: NoticeItem[] }>();
    for (const n of items) {
      const key = n.projectId || '-';
      if (!map.has(key)) map.set(key, { key, title: n.projectTitle || w('ui.Bell.otherNotices'), data: [] });
      map.get(key)?.data.push(n);
    }
    return [...map.values()];
  }, [items]);

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={st.tools}>
        <Chips<FilterKey>
          items={(Object.keys(FILTERS) as FilterKey[]).map(k => ({ key: k, label: w(`ui.Bell.filter.${k}`) }))}
          value={filter}
          onChange={setFilter}
          style={{ paddingHorizontal: 12 }}
        />
        <Pressable
          disabled={!unread && !items.some(n => !n.read)}
          onPress={readAll}
          style={st.allBtn}
          accessibilityRole="button"
        >
          {({ pressed }) => (
            <Text
              style={[st.all, !unread && !items.some(n => !n.read) && { color: c.faint }, pressed && { opacity: 0.6 }]}
            >
              {w('ui.Bell.markAllRead')}
            </Text>
          )}
        </Pressable>
      </View>
      {state === 'loading' ? (
        <Empty busy text={w('ui.Bell.loading')} />
      ) : state === 'failed' ? (
        <Empty
          plain
          text={w('ui.Bell.couldNotLoad')}
          action={w('ui.Bell.tryAgain')}
          onAction={() => load('first', filter, [])}
        />
      ) : (
        <SectionList
          sections={groups}
          keyExtractor={n => n.id}
          stickySectionHeadersEnabled
          refreshControl={
            <RefreshControl refreshing={false} onRefresh={() => load('first', filter, [])} colors={[c.ink]} />
          }
          ListEmptyComponent={
            <Text style={st.ntEmpty}>
              {filter === 'all' ? w('ui.Bell.nothingYet') : w('ui.Bell.nothingOfThisKind')}
            </Text>
          }
          renderSectionHeader={({ section }) => <Text style={st.ntGroup}>{section.title}</Text>}
          renderItem={({ item: n }) => (
            <Pressable
              onPress={() => press(n)}
              accessibilityRole="button"
              style={({ pressed }) => [
                st.nt,
                !n.read && { backgroundColor: '#fffbed' },
                pressed && { backgroundColor: c.subtle },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {!n.read && <View style={st.dot} accessibilityLabel={w('ui.Bell.unread')} />}
                <Text style={st.ntWhat} numberOfLines={2}>
                  <Text style={!n.read ? type(700) : type(600)}>{n.what || n.text}</Text>
                  {n.code ? ` · ${n.code}` : ''}
                </Text>
              </View>
              {!!n.note && (
                <Text style={st.ntNote} numberOfLines={2}>
                  {n.note}
                </Text>
              )}
              <Text style={st.time}>{fmtAgo(n.at) || fmtMinute(n.at)}</Text>
            </Pressable>
          )}
          ListFooterComponent={
            hasMore ? (
              <Button
                kind="ghost"
                small
                busy={more}
                title={w('ui.Bell.loadMore')}
                onPress={() => load('more', filter, items)}
                style={{ alignSelf: 'center', marginVertical: 12 }}
              />
            ) : (
              <View style={{ height: 16 }} />
            )
          }
        />
      )}
    </View>
  );
}

type Announcement = {
  id: string;
  title: string;
  body: string;
  at: string;
  by: string;
  audience: string;
  teams: string[];
  withdrawn: boolean;
  canAck: boolean;
  ackedAt: string | null;
  ackedBy: string | null;
};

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
  const revision = useRef(0);
  const load = useCallback(
    async (query = asked) => {
      const ticket = ++revision.current;
      try {
        const d = await api<{ props: { rows: Announcement[]; openCount: number } }>(
          `/notices${query ? `?q=${encodeURIComponent(query)}` : ''}`,
          { headers: { 'X-M3D-Page': '1' } },
        );
        if (ticket !== revision.current) return;
        setRows(d.props.rows || []);
        setOpenCount(Number(d.props.openCount) || 0);
        setFailed(false);
      } catch {
        if (ticket === revision.current) setFailed(true);
      }
    },
    [asked],
  );
  useFocusEffect(
    useCallback(() => {
      load();
      const off = live.on('notice', () => load());
      const offOpen = live.on('open', () => load());
      return () => {
        revision.current++;
        off();
        offOpen();
      };
    }, [load]),
  );
  const ack = async (n: Announcement) => {
    const ticket = revision.current;
    setBusy(n.id);
    setMsg(null);
    try {
      await post(`/notices/${encodeURIComponent(n.id)}/ack.json`);
      setMsg({ text: w('page.notices.acked') });
      if (ticket === revision.current) await load();
    } catch (e) {
      setMsg({ text: errorText(e, t.network), bad: true });
    }
    setBusy('');
  };
  const search = (query: string) => {
    setRows(null);
    if (query === asked) load();
    else setAsked(query);
  };
  if (!rows) return failed ? <Empty title={t.network} action={t.retry} onAction={() => load()} /> : <Empty busy />;
  return (
    <FlatList
      data={rows}
      keyExtractor={n => n.id}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => load()} colors={[c.ink]} />}
      ListHeaderComponent={
        <View style={{ padding: 16, paddingBottom: 4 }}>
          <Text style={st.lead}>{w('page.notices.lead')}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              <Input
                placeholder={w('page.notices.searchPlaceholder')}
                value={q}
                onChangeText={setQ}
                returnKeyType="search"
                onSubmitEditing={() => search(q.trim())}
              />
            </View>
            <Button
              kind="ghost"
              title={w('common.search')}
              onPress={() => search(q.trim())}
              style={{ minHeight: 48 }}
            />
          </View>
          {!!asked && (
            <Button
              kind="link"
              small
              title={w('page.notices.clearSearch')}
              onPress={() => {
                setQ('');
                search('');
              }}
              style={{ alignSelf: 'flex-start', marginTop: 4 }}
            />
          )}
          {openCount > 0 && (
            <View style={{ marginTop: 12 }}>
              <Flash kind="warn" text={w('page.notices.waitingForYourConfirm', { n: openCount })} />
            </View>
          )}
          {!!msg && (
            <View style={{ marginTop: 12 }}>
              <Flash kind={msg.bad ? 'bad' : 'ok'} text={msg.text} />
            </View>
          )}
        </View>
      }
      ListEmptyComponent={<Empty text={asked ? w('page.notices.nothingMatches') : w('page.notices.noAnnouncements')} />}
      renderItem={({ item: n }) => {
        const shown = opened.includes(n.id);
        const pill = n.withdrawn ? (
          <Pill tone="closed" text={w('page.notices.withdrawn')} />
        ) : n.ackedAt ? (
          <Pill tone="info" text={w('page.notices.confirmed')} />
        ) : n.canAck ? (
          <Pill tone="act" text={w('page.notices.needsConfirm')} />
        ) : null;
        return (
          <View style={st.nb}>
            <Pressable
              onPress={() => setOpened(x => (shown ? x.filter(y => y !== n.id) : [...x, n.id]))}
              style={st.nbSum}
              accessibilityRole="button"
              accessibilityState={{ expanded: shown }}
            >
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
                <Text selectable style={st.body}>
                  {n.body}
                </Text>
                <Text style={[st.small, { marginTop: 10 }]}>
                  {[
                    n.by || '—',
                    n.audience === 'all' ? w('page.notices.everyone') : (n.teams || []).join(' · '),
                    n.ackedAt
                      ? w('page.notices.confirmedBy', { name: n.ackedBy || '—', at: fmtTimeFull(n.ackedAt) })
                      : '',
                  ]
                    .filter(Boolean)
                    .join('  ·  ')}
                </Text>
                {n.canAck && !n.withdrawn && (
                  <Button
                    title={w('page.notices.confirmForMyGroup')}
                    busy={busy === n.id}
                    onPress={() => ack(n)}
                    style={{ marginTop: 12, alignSelf: 'flex-start' }}
                  />
                )}
              </View>
            )}
          </View>
        );
      }}
    />
  );
}

const st = StyleSheet.create({
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  tools: { borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: c.surface },
  allBtn: { alignSelf: 'flex-end', paddingHorizontal: 16, minHeight: 44, justifyContent: 'center' },
  all: { color: c.ink, fontSize: fs.xs, ...type(600) },
  ntGroup: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: c.subtle,
    color: c.muted,
    fontSize: fs.xs,
    letterSpacing: 0.2,
    ...type(650),
  },
  ntEmpty: { padding: 16, color: c.muted, fontSize: fs.sm, ...type(400) },
  nt: {
    minHeight: 64,
    paddingVertical: 14,
    paddingLeft: 28,
    paddingRight: 16,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  dot: { position: 'absolute', left: -14, width: 7, height: 7, borderRadius: 4, backgroundColor: c.ink },
  ntWhat: { flex: 1, fontSize: fs.base, color: c.text, ...type(400) },
  ntNote: { fontSize: fs.sm, color: c.text2, ...type(400) },
  lead: { fontSize: fs.sm, color: c.muted, lineHeight: 19, ...type(400) },
  nb: {
    marginHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
  },
  nbSum: { flexDirection: 'row', gap: 8, padding: 14 },
  nbArrow: { width: 14, color: c.muted, fontSize: fs.sm, marginTop: 1 },
  nbTitle: { fontSize: fs.base, color: c.text, ...type(600) },
  nbBody: { paddingHorizontal: 14, paddingBottom: 14, paddingTop: 2, marginLeft: 22 },
  body: { fontSize: fs.base, color: c.text, lineHeight: 21, ...type(400) },
});
