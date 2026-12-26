import { useIsFocused } from '@react-navigation/native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { api, post } from '../../../services/api';
import { useBadgeSync } from '../../../services/badges';
import { fmtAgo, fmtMinute } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Button, Chips, Empty, Flash, Icon } from '../../components';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';
import { c, fs, type } from '../../theme';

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

const REFRESH_ON = ['notice', 'resync'] as const;

const markAllRead = () => post<{ unread: number }>('/notices/api/read', { all: true });

/** Said beside the list, which stays as it was */
const Missed = () => (
  <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
    <Flash kind="bad" text={w('ui.Bell.couldNotLoad')} />
  </View>
);

/** The bell's list, grouped by project (website ui/Bell.tsx) */
export function Feed({ openPath, onUnread }: { openPath: (path: string) => void; onUnread: (n: number) => void }) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [items, setItems] = useState<NoticeItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [more, setMore] = useState(false);
  const [pulling, setPulling] = useState(false);
  /** What could not be loaded while the list stays as it was */
  const [missed, setMissed] = useState<'' | 'pull' | 'more'>('');
  const turn = useRef(0);
  const seen = useRef(false);
  const loadedFilter = useRef<FilterKey | null>(null);
  const focused = useIsFocused();
  useBadgeSync('notice', focused && state === 'failed', onUnread);

  const count = useCallback(
    (n: number) => {
      setUnread(n);
      onUnread(n);
    },
    [onUnread],
  );

  const load = useCallback(
    async (how: 'first' | 'pull' | 'more' | 'refresh', f: FilterKey, list: NoticeItem[]) => {
      const mine = ++turn.current;
      const kind = FILTERS[f];
      const before = how === 'more' && list.length ? list[list.length - 1].id : '';
      if (how === 'first') setState('loading');
      if (how === 'more') setMore(true);
      if (how === 'pull') setPulling(true);
      if (how !== 'refresh') setMissed('');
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
        count(d.unread);
        setState('ready');
        if (how === 'refresh') setMissed(x => (x === 'pull' ? '' : x));
        // opening the list is reading it (the site's bell panel): the count goes to 0, the dots stay while it is open
        if (d.unread && !seen.current) {
          seen.current = true;
          count(0);
          markAllRead().then(
            x => {
              if (mine === turn.current) {
                count(x.unread);
              }
            },
            () => {
              if (mine === turn.current) {
                seen.current = false;
                count(d.unread);
              }
            },
          );
        }
      } catch {
        if (mine === turn.current) {
          if (how === 'first') setState('failed');
          else if (how !== 'refresh') setMissed(how);
        }
      }
      if (mine === turn.current) {
        setMore(false);
        setPulling(false);
      }
    },
    [count],
  );

  const itemsRef = useRef(items);
  itemsRef.current = items;
  const refresh = useCallback(() => {
    seen.current = false;
    if (loadedFilter.current === filter && itemsRef.current.length) load('refresh', filter, itemsRef.current);
    else load('first', filter, []);
  }, [filter, load]);
  useFocusRefresh(refresh, turn, REFRESH_ON);

  const readAll = () => {
    setItems(list => list.map(n => ({ ...n, read: true })));
    count(0);
    markAllRead().then(
      d => count(d.unread),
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

  const allRead = !unread && !items.some(n => !n.read);
  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <View style={st.tools}>
        <Chips<FilterKey>
          items={(Object.keys(FILTERS) as FilterKey[]).map(k => ({ key: k, label: w(`ui.Bell.filter.${k}`) }))}
          value={filter}
          onChange={setFilter}
          style={{ paddingHorizontal: 12 }}
        />
        <Pressable disabled={allRead} onPress={readAll} style={st.allBtn} accessibilityRole="button">
          {({ pressed }) => (
            <Text style={[st.all, allRead && { color: c.faint }, pressed && { opacity: 0.6 }]}>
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
            <RefreshControl refreshing={pulling} onRefresh={() => load('pull', filter, [])} colors={[c.ink]} />
          }
          ListHeaderComponent={missed === 'pull' ? <Missed /> : undefined}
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
                !n.read && { backgroundColor: c.fresh },
                pressed && { backgroundColor: c.subtle },
              ]}
            >
              <View style={[st.symbol, !n.read && { backgroundColor: c.act }]}>
                <Icon
                  name={n.kind === 'submitted' ? 'upload' : n.kind?.includes('review') ? 'tasks' : 'bell'}
                  size={18}
                  color={n.read ? c.muted : c.actInk}
                />
              </View>
              <View style={{ flex: 1, gap: 5 }}>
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
              </View>
            </Pressable>
          )}
          ListFooterComponent={
            hasMore ? (
              <>
                {missed === 'more' && <Missed />}
                <Button
                  kind="ghost"
                  small
                  busy={more}
                  title={missed === 'more' ? w('ui.Bell.tryAgain') : w('ui.Bell.loadMore')}
                  onPress={() => load('more', filter, items)}
                  style={{ alignSelf: 'center', marginVertical: 12 }}
                />
              </>
            ) : (
              <View style={{ height: 16 }} />
            )
          }
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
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
    paddingLeft: 16,
    flexDirection: 'row',
    paddingRight: 16,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  symbol: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.bg,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.ink, marginRight: 6 },
  ntWhat: { flex: 1, fontSize: fs.base, color: c.text, ...type(400) },
  ntNote: { fontSize: fs.sm, lineHeight: 20, color: c.muted, ...type(400) },
});
