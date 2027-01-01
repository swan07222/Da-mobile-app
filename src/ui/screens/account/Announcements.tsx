import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorText, page, post } from '../../../services/api';
import { keepAnswer, keptAnswer } from '../../../services/cache';
import { fmtMinuteBj } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { stepped } from '../../../services/live';
import { Button, Empty, FileRow, Flash, FoldArrow, Input, Pill } from '../../components';
import { useFiles } from '../../hooks/useFiles';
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
  files: { name: string; size: number }[];
  withdrawn: boolean;
  canAck: boolean;
  /** When this person confirmed it, and when its text was changed; '' for never */
  ackedAt: string;
  corrected: string;
};
type Rows = { rows: Announcement[]; openCount: number };
const KEPT = 'announcements';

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
        <View style={st.nbArrow}>
          <FoldArrow open={shown} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={st.nbTitle}>{n.title}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <Text style={st.time}>{fmtMinuteBj(n.at)}</Text>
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
              n.corrected ? w('ui.NoticeGate.corrected', { at: fmtMinuteBj(n.corrected) }) : '',
              n.ackedAt ? w('page.notices.confirmedOn', { at: fmtMinuteBj(n.ackedAt) }) : '',
            ]
              .filter(Boolean)
              .join('  ·  ')}
          </Text>
          {n.files?.length > 0 && <Attachments id={n.id} files={n.files} title={n.title} />}
          {n.canAck && !n.withdrawn && (
            <Button
              title={w('ui.NoticeGate.readIt')}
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

/** What came with an announcement */
function Attachments({ id, files, title }: { id: string; files: Announcement['files']; title: string }) {
  const { job, get } = useFiles(`notice:${id}:`, title, { name: 'Announcements' });
  return (
    <View style={{ marginTop: 8 }}>
      {files.map((f, i) => (
        <FileRow
          key={`${f.name}-${f.size}`}
          name={f.name}
          size={f.size}
          job={job(String(i))}
          onPress={() => get(String(i), `/notices/${encodeURIComponent(id)}/file/${i}`, f.name, f.size)}
        />
      ))}
    </View>
  );
}

const REFRESH_ON = ['notice', 'open'] as const;

/**
 * The announcements (website /notices): search, and how many wait for this person, who confirms each for themselves. The last
 * ones seen are there without a connection.
 */
export function Announcements() {
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  const [rows, setRows] = useState<Announcement[] | null>(null);
  const [openCount, setOpenCount] = useState(0);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const revision = useRef(0);
  const load = useCallback(
    async (query = asked) => {
      const ticket = ++revision.current;
      try {
        const { props: d } = await page<Rows>(`/notices${query ? `?q=${encodeURIComponent(query)}` : ''}`);
        if (ticket !== revision.current) return;
        setRows(d.rows || []);
        setOpenCount(Number(d.openCount) || 0);
        setFailed('');
        if (!query) void keepAnswer(KEPT, { rows: d.rows, openCount: d.openCount });
      } catch (e) {
        if (ticket === revision.current) setFailed(errorText(e, t.network, t.serverError));
      }
    },
    [asked],
  );
  const refresh = useCallback(() => load(), [load]);
  useFocusRefresh(refresh, revision, REFRESH_ON);
  // What this phone last saw, until the site answers or when it cannot be reached
  useEffect(() => {
    if (asked) return;
    let on = true;
    void keptAnswer<Rows>(KEPT).then(kept => {
      if (!on || !kept) return;
      setRows(old => old ?? kept.rows);
      setOpenCount(old => old || kept.openCount);
    });
    return () => {
      on = false;
    };
  }, [asked]);
  const ack = useCallback(
    async (n: Announcement) => {
      const ticket = revision.current;
      setBusy(n.id);
      setMsg(null);
      try {
        await post(`/notices/${encodeURIComponent(n.id)}/ack.json`);
        setMsg({ text: w('page.notices.acked') });
        stepped();
        if (ticket === revision.current) await load();
      } catch (e) {
        setMsg({ text: errorText(e, t.network, t.serverError), bad: true });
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
  if (!rows) return failed ? <Empty title={failed} action={t.retry} onAction={refresh} /> : <Empty busy />;
  return (
    <FlatList
      data={rows}
      keyboardShouldPersistTaps="handled"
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
          {!!failed && (
            <View style={{ marginTop: 12 }}>
              <Flash kind="bad" text={failed} />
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
  lead: { fontSize: fs.sm, color: c.muted, lineHeight: 20, ...type(400) },
  nb: {
    marginHorizontal: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
  },
  nbSum: { flexDirection: 'row', gap: 8, padding: 14 },
  nbArrow: { marginTop: 2, marginRight: -2 },
  nbTitle: { fontSize: fs.base, color: c.text, ...type(600) },
  nbBody: { paddingHorizontal: 14, paddingBottom: 14, paddingTop: 2, marginLeft: 22 },
  body: { fontSize: fs.base, color: c.text, lineHeight: 22, ...type(400) },
});
