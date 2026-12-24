import { memo, useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorText, page, post } from '../../../services/api';
import { fmtTimeFull } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Button, Empty, Flash, Input, Pill } from '../../components';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';
import { c, fs, r, type } from '../../theme';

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

/** One announcement; memo: the search box above the list draws the list again at every letter */
const AnnouncementRow = memo(function AnnouncementRow({
  n,
  shown,
  busy,
  toggle,
  ack,
}: {
  n: Announcement;
  shown: boolean;
  busy: boolean;
  toggle: (id: string) => void;
  ack: (n: Announcement) => void;
}) {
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
        onPress={() => toggle(n.id)}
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
              n.ackedAt ? w('page.notices.confirmedBy', { name: n.ackedBy || '—', at: fmtTimeFull(n.ackedAt) }) : '',
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </Text>
          {n.canAck && !n.withdrawn && (
            <Button
              title={w('page.notices.confirmForMyGroup')}
              busy={busy}
              onPress={() => ack(n)}
              style={{ marginTop: 12, alignSelf: 'flex-start' }}
            />
          )}
        </View>
      )}
    </View>
  );
});

const REFRESH_ON = ['notice', 'open'] as const;

/** The group announcements (website /notices): search, how many wait for this person, and Confirm for my group */
export function Board() {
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
        const d = await page<{ rows: Announcement[]; openCount: number }>(
          `/notices${query ? `?q=${encodeURIComponent(query)}` : ''}`,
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
  const refresh = useCallback(() => load(), [load]);
  useFocusRefresh(refresh, revision, REFRESH_ON);
  const ack = useCallback(
    async (n: Announcement) => {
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
    },
    [load],
  );
  const toggle = useCallback(
    (id: string) => setOpened(x => (x.includes(id) ? x.filter(y => y !== id) : [...x, id])),
    [],
  );
  const search = (query: string) => {
    setRows(null);
    if (query === asked) load();
    else setAsked(query);
  };
  if (!rows) return failed ? <Empty title={t.network} action={t.retry} onAction={refresh} /> : <Empty busy />;
  return (
    <FlatList
      data={rows}
      keyExtractor={n => n.id}
      refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} colors={[c.ink]} />}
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
      renderItem={({ item: n }) => (
        <AnnouncementRow n={n} shown={opened.includes(n.id)} busy={busy === n.id} toggle={toggle} ack={ack} />
      )}
    />
  );
}

const st = StyleSheet.create({
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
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
