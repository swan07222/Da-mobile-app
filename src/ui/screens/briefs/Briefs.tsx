// The briefs of a team lead (website pages/briefs.tsx): tiles (open, unread), then each brief's pills (open or closed, my
// state, new), the client, the due date and my comments and samples. A tap opens the brief (Brief.tsx).
import { useCallback, useRef, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { errorText, page } from '../../../services/api';
import type { BriefRow, Status } from '../../../services/briefs';
import { fmtTimeFull } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Empty, Flash, Icon, Pill, type Tone } from '../../components';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';
import { c, fs, r as radius, type } from '../../theme';
import { noClient, st as shared } from './parts';

const REFRESH_ON = ['notice', 'open'] as const;

const myState = (s: Status): [string, Tone] =>
  (
    ({
      selected: [w('page.briefs.selected'), 'pass'],
      sample: [w('page.briefs.sampleSent'), 'info'],
      feedback: [w('page.briefs.commentSent'), 'info'],
      none: [w('page.briefs.noResponse'), 'act'],
    }) as Record<Status, [string, Tone]>
  )[s] || [s, 'idle'];

export function Briefs({ open }: { open: (id: string, title: string) => void }) {
  const [rows, setRows] = useState<BriefRow[] | null>(null);
  const [counts, setCounts] = useState({ open: 0, unread: 0 });
  /** The person pulled the list: only that shows the wheel */
  const [pulled, setPulled] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++revision.current;
    try {
      const p = (await page<{ rows: BriefRow[]; openCount: number; unreadCount: number }>('/briefs')).props;
      if (ticket !== revision.current) return;
      setRows(p.rows || []);
      setCounts({ open: p.openCount || 0, unread: p.unreadCount || 0 });
      setError('');
    } catch (e) {
      if (ticket === revision.current) setError(errorText(e, t.network, t.error));
    }
  }, []);
  const pull = () => {
    setPulled(true);
    void load().finally(() => setPulled(false));
  };
  useFocusRefresh(load, revision, REFRESH_ON);
  if (!rows) return error ? <Empty title={error} action={t.retry} onAction={load} /> : <Empty busy />;
  return (
    <FlatList
      data={rows}
      keyExtractor={b => b.id}
      refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} colors={[c.ink]} />}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 4 }}>
          <Text style={shared.lead}>{t.briefHelp}</Text>
          {!!error && <Flash kind="bad" text={error} />}
          <View style={st.tiles}>
            <Tile n={counts.open} text={w('page.briefs.openBriefs')} />
            <Tile n={counts.unread} text={w('page.briefs.unread')} hot={counts.unread > 0} />
          </View>
        </View>
      }
      ListEmptyComponent={
        <View style={shared.card}>
          <Text style={shared.empty}>{w('page.briefs.noBriefsYetTheyAppear')}</Text>
        </View>
      }
      renderItem={({ item: b }) => {
        const [text, tone] = myState(b.status);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => open(b.id, b.title)}
            style={({ pressed }) => [
              shared.card,
              b.unread && { borderLeftWidth: 3, borderLeftColor: c.act },
              pressed && { backgroundColor: c.hover },
            ]}
          >
            <Text style={st.title} numberOfLines={3}>
              {b.title}
            </Text>
            <View style={shared.pills}>
              <Pill tone={b.open ? 'info' : 'closed'} text={b.open ? w('common.open2') : w('page.briefs.closed')} />
              <Pill tone={tone} text={text} />
              {b.unread && <Pill tone="act" text={w('page.briefs.new')} />}
              <Text style={shared.time}>{fmtTimeFull(b.publishedAt)}</Text>
            </View>
            <Text style={shared.meta}>
              {w('common.client2')}
              {b.client || noClient()}
              {b.feedbackUntil ? `   ${w('page.briefs.due')}${b.feedbackUntil}` : ''}
            </Text>
            <Text style={shared.meta}>
              {w('page.briefs.myComments')} <Text style={st.b}>{b.feedback}</Text> · {w('page.briefs.mySamples')}{' '}
              <Text style={st.b}>{b.samples}</Text>
            </Text>
            {b.docs.length + b.videos.length + b.results.length > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Icon name="clip" size={14} color={c.muted} />
                <Text style={[shared.meta, { flex: 1 }]} numberOfLines={1}>
                  {[...b.docs, ...b.videos, ...b.results].map(f => f.name).join(' · ')}
                </Text>
              </View>
            )}
            <View style={st.openRow}>
              <Text style={st.openLink}>{b.open ? w('page.briefs.openCommentUploadSample') : t.open}</Text>
              <Icon name="arrow" size={17} />
            </View>
          </Pressable>
        );
      }}
    />
  );
}

function Tile({ n, text, hot }: { n: number; text: string; hot?: boolean }) {
  return (
    <View style={[st.tile, hot && { borderColor: c.act, backgroundColor: c.act }]}>
      <Text style={[st.tileN, hot && { color: c.actInk }]}>{n}</Text>
      <Text style={[st.tileText, hot && { color: c.actInk }]}>{text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, borderRadius: radius, padding: 12 },
  tileN: { fontSize: fs.xl, color: c.text, ...type(800, true) },
  tileText: { fontSize: fs.sm, color: c.text2, ...type(600) },
  title: { fontSize: 18, color: c.text, lineHeight: 24, ...type(700) },
  b: { color: c.text, ...type(700, true) },
  openRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: c.line,
    paddingTop: 12,
    marginTop: 3,
  },
  openLink: { flexShrink: 1, fontSize: fs.sm, color: c.ink, ...type(600) },
});
