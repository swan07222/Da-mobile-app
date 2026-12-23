// Project briefs for team leads (website pages/briefs.tsx and pages/brief.tsx, read as data): the list with its tiles (open,
// unread), each brief's pills (open or closed, my state, new), the client, the due date and my comments and samples; a brief
// with its note, attachments (documents, demo videos, example results), my comments with the comment box, and the team's
// samples with their states and the upload. Briefs are published by dispatch on the website; leads only comment and send samples.
import { useHeaderHeight } from '@react-navigation/elements';
import { useFocusEffect } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authHeaders, errorText, page, postForm } from '../../services/api';
import { currentSite } from '../../services/config';
import { appendFile, discardUpload, download, localFile, share } from '../../services/files';
import { fmtBytes, fmtTimeFull } from '../../services/format';
import { t, w } from '../../services/i18n';
import * as live from '../../services/live';
import { c, fs, r as radius, title as titleType, type } from '../theme';
import { Button, Empty, Flash, Input, KeyboardScreen, Pill, Progress, type Tone } from '../components';
import { Icon } from '../icons';

type Att = { idx: number; name: string; size: number };
type Status = 'selected' | 'sample' | 'feedback' | 'none';
type BriefRow = {
  id: string;
  title: string;
  client: string;
  publishedAt: string;
  feedbackUntil: string;
  open: boolean;
  unread: boolean;
  feedback: number;
  samples: number;
  status: Status;
  docs: Att[];
  videos: Att[];
  results: Att[];
};
type Sample = {
  idx: number;
  status: string;
  at: string;
  fileName: string;
  size: number;
  video: boolean;
  note: string;
  reviewNote: string;
};
type BriefPage = {
  brief: { id: string; title: string; client: string; publishedAt: string; feedbackUntil: string; note: string };
  docs: Att[];
  videos: Att[];
  results: Att[];
  feedback: { who: string; at: string; text: string }[];
  samples: Sample[];
  open: boolean;
  team: string;
  maxUploadMB: number;
  message: string;
  error: string;
};

/** May this account see briefs (team leads and co-admins; the site answers 403 to others) */
export async function canSeeBriefs(): Promise<boolean> {
  try {
    await page('/briefs');
    return true;
  } catch {
    return false;
  }
}

const none = () => w('briefs.parts.notFilled');
const myState = (s: Status): [string, Tone] =>
  (
    ({
      selected: [w('page.briefs.selected'), 'pass'],
      sample: [w('page.briefs.sampleSent'), 'info'],
      feedback: [w('page.briefs.commentSent'), 'info'],
      none: [w('page.briefs.noResponse'), 'act'],
    }) as Record<Status, [string, Tone]>
  )[s] || [s, 'idle'];
const sampleState = (s: string): [string, Tone] =>
  s === 'selected'
    ? [w('briefs.parts.selected'), 'pass']
    : s === 'rejected'
      ? [w('briefs.parts.notUsed'), 'bad']
      : s === 'superseded'
        ? [w('briefs.parts.superseded'), 'closed']
        : [w('briefs.parts.received'), 'info'];

export function Briefs({ open }: { open: (id: string, title: string) => void }) {
  const [rows, setRows] = useState<BriefRow[] | null>(null);
  const [counts, setCounts] = useState({ open: 0, unread: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++revision.current;
    setBusy(true);
    try {
      const p = (await page<{ rows: BriefRow[]; openCount: number; unreadCount: number }>('/briefs')).props;
      if (ticket !== revision.current) return;
      setRows(p.rows || []);
      setCounts({ open: p.openCount || 0, unread: p.unreadCount || 0 });
      setError('');
    } catch (e) {
      if (ticket === revision.current) setError(errorText(e, t.network, t.error));
    }
    if (ticket === revision.current) setBusy(false);
  }, []);
  useFocusEffect(
    useCallback(() => {
      load();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(load, 300);
      };
      const offs = ['notice', 'open'].map(e => live.on(e, soon));
      return () => {
        revision.current++;
        clearTimeout(timer);
        offs.forEach(f => {
          f();
        });
      };
    }, [load]),
  );
  if (!rows) return error ? <Empty title={error} action={t.retry} onAction={load} /> : <Empty busy />;
  return (
    <FlatList
      data={rows}
      keyExtractor={b => b.id}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={load} colors={[c.ink]} />}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 4 }}>
          <Text style={st.lead}>{t.briefHelp}</Text>
          {!!error && <Flash kind="bad" text={error} />}
          <View style={st.tiles}>
            <Tile n={counts.open} text={w('page.briefs.openBriefs')} />
            <Tile n={counts.unread} text={w('page.briefs.unread')} hot={counts.unread > 0} />
          </View>
        </View>
      }
      ListEmptyComponent={
        <View style={st.card}>
          <Text style={st.empty}>{w('page.briefs.noBriefsYetTheyAppear')}</Text>
        </View>
      }
      renderItem={({ item: b }) => {
        const [text, tone] = myState(b.status);
        return (
          <Pressable
            accessibilityRole="button"
            onPress={() => open(b.id, b.title)}
            style={({ pressed }) => [
              st.card,
              b.unread && { borderLeftWidth: 3, borderLeftColor: c.act },
              pressed && { backgroundColor: c.hover },
            ]}
          >
            <Text style={st.title} numberOfLines={3}>
              {b.title}
            </Text>
            <View style={st.pills}>
              <Pill tone={b.open ? 'info' : 'closed'} text={b.open ? w('common.open2') : w('page.briefs.closed')} />
              <Pill tone={tone} text={text} />
              {b.unread && <Pill tone="act" text={w('page.briefs.new')} />}
              <Text style={st.time}>{fmtTimeFull(b.publishedAt)}</Text>
            </View>
            <Text style={st.meta}>
              {w('common.client2')}
              {b.client || none()}
              {b.feedbackUntil ? `   ${w('page.briefs.due')}${b.feedbackUntil}` : ''}
            </Text>
            <Text style={st.meta}>
              {w('page.briefs.myComments')} <Text style={st.b}>{b.feedback}</Text> · {w('page.briefs.mySamples')}{' '}
              <Text style={st.b}>{b.samples}</Text>
            </Text>
            {b.docs.length + b.videos.length + b.results.length > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Icon name="clip" size={14} color={c.muted} />
                <Text style={[st.meta, { flex: 1 }]} numberOfLines={1}>
                  {[...b.docs, ...b.videos, ...b.results].map(f => f.name).join(' · ')}
                </Text>
              </View>
            )}
            <Text style={st.openLink}>{b.open ? w('page.briefs.openCommentUploadSample') : t.open} →</Text>
          </Pressable>
        );
      }}
    />
  );
}

function Tile({ n, text, hot }: { n: number; text: string; hot?: boolean }) {
  return (
    <View style={[st.tile, hot && { borderColor: c.act, backgroundColor: '#fdf8de' }]}>
      <Text style={st.tileN}>{n}</Text>
      <Text style={st.tileText}>{text}</Text>
    </View>
  );
}

function Section({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={st.section}>
      <View style={st.sectionHead}>
        <Text style={st.sectionTitle}>
          {title} <Text style={st.sectionSub}>{sub}</Text>
        </Text>
      </View>
      <View style={{ padding: 14, gap: 10 }}>{children}</View>
    </View>
  );
}

export default function Brief({ id }: { id: string }) {
  const [d, setD] = useState<BriefPage | null>(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [sampleNote, setSampleNote] = useState('');
  const [pick, setPick] = useState<{ uri: string; name: string; size: number; mime: string } | null>(null);
  const uploading = useRef('');
  useEffect(
    () => () => {
      if (pick?.uri !== uploading.current) discardUpload(pick?.uri);
    },
    [pick?.uri],
  );
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [getting, setGetting] = useState<{ key: string; p: number } | null>(null);
  const alive = useRef(true);
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const downloading = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      downloading.current?.abort();
    };
  }, []);
  const base = `/briefs/${encodeURIComponent(id)}`;

  const load = useCallback(async () => {
    try {
      setD((await page<BriefPage>(base)).props);
      setError('');
    } catch (e) {
      setError(errorText(e, t.network, t.error));
    }
  }, [base]);
  useEffect(() => {
    load();
  }, [load]);

  const acting = useRef(false);
  async function act(name: string, step: () => Promise<string>) {
    if (acting.current) return;
    acting.current = true;
    setBusy(name);
    setMsg(null);
    try {
      const ok = await step();
      if (alive.current) setMsg({ ok: true, text: ok });
      await load();
    } catch (e) {
      if (alive.current) setMsg({ ok: false, text: errorText(e, t.network, t.error) });
    } finally {
      acting.current = false;
      if (alive.current) setBusy('');
    }
  }

  const sendFeedback = () =>
    act('feedback', async () => {
      await postForm(`${base}/feedback`, { text: text.trim() });
      setText('');
      return w('page.brief.commentSubmitted');
    });

  async function choose() {
    // every file is offered and the kind checked after: phones (Huawei, Xiaomi…) often give a ZIP another type, and the
    // picker then greys it out
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true }).catch(() => null);
    if (!alive.current) return discardUpload(r?.assets?.[0]?.uri);
    if (!r) {
      setMsg({ ok: false, text: t.storageError });
      return;
    }
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    const video = /^video\//.test(a.mimeType || '') || /\.(mp4|mov|m4v|avi|mkv|webm)$/i.test(a.name);
    if (!video && !/\.zip$/i.test(a.name)) {
      discardUpload(a.uri);
      setMsg({ ok: false, text: w('page.brief.videoOrZipUpTo', { maxUploadMB: d?.maxUploadMB ?? '' }) });
      return;
    }
    setMsg(null);
    const mime = video ? (a.mimeType && /^video\//.test(a.mimeType) ? a.mimeType : 'video/mp4') : 'application/zip';
    setPick({ uri: a.uri, name: a.name, size: a.size || 0, mime });
  }
  const sendSample = () =>
    pick &&
    act('sample', async () => {
      const f = new FormData();
      f.append('note', sampleNote.trim());
      appendFile(f, 'sample', { uri: pick.uri, name: pick.name, type: pick.mime });
      uploading.current = pick.uri;
      try {
        await postForm(`${base}/sample`, f, 30 * 60e3);
      } finally {
        uploading.current = '';
        if (!alive.current) discardUpload(pick.uri);
      }
      setSampleNote('');
      setPick(null);
      return w('page.brief.sampleUploaded');
    });

  async function getFile(kind: string, f: { idx: number; name: string }) {
    const key = `${kind}-${f.idx}`;
    if (downloading.current) return;
    const ctrl = new AbortController();
    downloading.current = ctrl;
    setGetting({ key, p: 0 });
    try {
      const file = await download(
        `${base}/file/${kind}/${f.idx}?dl=1`,
        localFile(['briefs', id], `${kind}-${f.idx}-${f.name}`),
        p => alive.current && setGetting({ key, p }),
        ctrl.signal,
      );
      if (alive.current && !ctrl.signal.aborted) await share(file, f.name);
    } catch {
      if (alive.current) setMsg({ ok: false, text: t.network });
    }
    downloading.current = null;
    if (alive.current) setGetting(null);
  }

  if (!d) return error ? <Empty title={error} action={t.retry} onAction={load} /> : <Empty busy />;
  const fileRow = (kind: string, f: Att, label?: string) => {
    const key = `${kind}-${f.idx}`;
    return (
      <Pressable
        accessibilityRole="button"
        key={key}
        style={({ pressed }) => [st.file, pressed && { backgroundColor: c.hover }]}
        onPress={() => !getting && getFile(kind, f)}
      >
        {kind === 'demoVideos' && (
          <View style={st.thumb}>
            <Image
              source={{ uri: `${currentSite()}${base}/thumb/demoVideos/${f.idx}`, headers: authHeaders() }}
              style={StyleSheet.absoluteFill}
            />
            <View style={st.playDot}>
              <Icon name="play" size={14} color="#fff" />
            </View>
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.fileName} numberOfLines={2}>
            {label ? <Text style={st.kind}>{label} </Text> : null}
            {f.name}
          </Text>
          {getting?.key === key ? (
            <Progress pct={Math.floor(getting.p * 100)} />
          ) : (
            <Text style={st.meta}>{fmtBytes(f.size)}</Text>
          )}
        </View>
        <Text style={st.dl}>{w('common.download')}</Text>
      </Pressable>
    );
  };
  const list = (kind: string, rows: Att[]) =>
    rows.length ? rows.map(f => fileRow(kind, f)) : <Text style={st.empty}>{w('briefs.parts.none')}</Text>;
  return (
    <KeyboardScreen offset={headerHeight}>
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 6 }}>
          <Text style={[st.h1, titleType]}>{d.brief.title}</Text>
          <View style={st.pills}>
            <Pill tone={d.open ? 'info' : 'closed'} text={d.open ? w('common.open2') : w('common.closed')} />
          </View>
          <Text style={st.lead}>
            {w('common.client2')}
            {d.brief.client || none()} · {w('page.brief.published')}
            {fmtTimeFull(d.brief.publishedAt)}
            {d.brief.feedbackUntil ? ` · ${w('common.due')}${d.brief.feedbackUntil}` : ''}
            {d.team ? ` · ${w('page.brief.myTeam')}${d.team}` : ''}
          </Text>
        </View>
        {!!msg && <Flash kind={msg.ok ? 'ok' : 'bad'} text={msg.text} />}
        {!!d.error && <Flash kind="bad" text={d.error} />}
        {!d.open && <Flash kind="bad" text={w('page.brief.thisBriefIsClosedOr')} />}
        {!!d.brief.note && (
          <View style={st.card}>
            <Text selectable style={st.note}>
              {d.brief.note}
            </Text>
          </View>
        )}

        <Section title={w('briefs.parts.attachments')} sub={w('briefs.parts.requirementsDemoVideosExampleResults')}>
          <Text style={st.label}>{w('briefs.parts.requirementDocuments')}</Text>
          {list('docs', d.docs)}
          <Text style={[st.label, { marginTop: 6 }]}>{w('briefs.parts.demoVideos')}</Text>
          {list('demoVideos', d.videos)}
          <Text style={[st.label, { marginTop: 6 }]}>{w('briefs.parts.exampleResultFiles')}</Text>
          {list('demoResults', d.results)}
        </Section>

        <Section title={w('page.brief.myComments')} sub={w('page.brief.onlyDispatchSeesAllLeaders')}>
          {d.feedback.length ? (
            d.feedback.map(f => (
              <View key={`${f.at}:${f.who}:${f.text}`} style={st.item}>
                <Text style={st.meta}>
                  <Text style={st.who}>{f.who}</Text> {fmtTimeFull(f.at)}
                </Text>
                <Text selectable style={st.note}>
                  {f.text}
                </Text>
              </View>
            ))
          ) : (
            <Text style={st.empty}>{w('page.brief.youHaveNotCommentedYet')}</Text>
          )}
          {d.open && (
            <View style={{ gap: 8, marginTop: 6 }}>
              <Text style={st.label}>{w('page.brief.leaveAComment')}</Text>
              <Input
                multiline
                maxLength={3000}
                value={text}
                onChangeText={setText}
                placeholder={w('page.brief.yourViewOnScopeDifficulty')}
                style={{ minHeight: 96 }}
              />
              <Button
                title={w('page.brief.submitComment')}
                onPress={sendFeedback}
                busy={busy === 'feedback'}
                disabled={!text.trim()}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          )}
        </Section>

        <Section title={w('page.brief.teamSample')} sub={w('page.brief.videoOrZipANew')}>
          {d.samples.length ? (
            d.samples.map(s => {
              const [label, tone] = sampleState(s.status);
              return (
                <View key={s.idx} style={st.item}>
                  <View style={st.pills}>
                    <Text style={st.who} numberOfLines={1}>
                      {s.fileName}
                    </Text>
                    <Pill tone={tone} text={label} />
                    <Text style={st.time}>{fmtTimeFull(s.at)}</Text>
                  </View>
                  <Text style={st.meta}>
                    <Text
                      style={st.link}
                      onPress={() => !getting && getFile('samples', { idx: s.idx, name: s.fileName })}
                    >
                      {w('page.brief.downloadSample')}
                    </Text>
                    {'   '}
                    {fmtBytes(s.size)}
                    {'   '}
                    {s.video ? w('common.video') : 'ZIP'}
                  </Text>
                  {getting?.key === `samples-${s.idx}` && <Progress pct={Math.floor(getting.p * 100)} />}
                  {!!s.note && <Text style={st.note}>{s.note}</Text>}
                  {!!s.reviewNote && (
                    <Text style={st.meta}>
                      {w('page.brief.noteFromDispatch')}
                      {s.reviewNote}
                    </Text>
                  )}
                </View>
              );
            })
          ) : (
            <Text style={st.empty}>{w('page.brief.youHaveNotUploadedA')}</Text>
          )}
          {d.open && (
            <View style={{ gap: 8, marginTop: 6 }}>
              <Text style={st.label}>{w('page.brief.uploadATeamSample')}</Text>
              <Pressable
                onPress={choose}
                disabled={!!busy}
                style={({ pressed }) => [st.pick, pressed && { backgroundColor: c.hover }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Icon name="upload" size={15} color={c.text} />
                  <Text style={st.pickBtn}>{w('ui.FilePick.chooseFile')}</Text>
                </View>
                <Text style={st.pickName} numberOfLines={1}>
                  {pick ? `${pick.name} · ${fmtBytes(pick.size)}` : w('ui.FilePick.noFileChosen')}
                </Text>
              </Pressable>
              <Text style={st.meta}>{w('page.brief.videoOrZipUpTo', { maxUploadMB: d.maxUploadMB })}</Text>
              <Text style={st.label}>{w('page.brief.noteOptional')}</Text>
              <Input
                maxLength={500}
                value={sampleNote}
                onChangeText={setSampleNote}
                placeholder={w('page.brief.approachScheduleEstimateEtc')}
              />
              <Button
                title={w('page.brief.uploadSample')}
                onPress={sendSample}
                busy={busy === 'sample'}
                disabled={!pick}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          )}
        </Section>
      </ScrollView>
    </KeyboardScreen>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: 24, lineHeight: 30, color: c.text },
  lead: { fontSize: fs.sm, color: c.muted, lineHeight: 20, ...type(400) },
  tiles: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, borderRadius: radius, padding: 12 },
  tileN: { fontSize: fs.xl, color: c.text, ...type(800, true) },
  tileText: { fontSize: fs.xs, color: c.muted, ...type(400) },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16, gap: 9 },
  title: { fontSize: fs.md, color: c.text, lineHeight: 22, ...type(700) },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  time: { fontSize: fs.xs, color: c.faint, ...type(400, true) },
  meta: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
  b: { color: c.text, ...type(700, true) },
  openLink: { fontSize: fs.sm, color: c.ink, marginTop: 4, ...type(600) },
  empty: { fontSize: fs.sm, color: c.muted, ...type(400) },
  section: {
    overflow: 'hidden',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius,
  },
  sectionHead: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    backgroundColor: c.subtle,
  },
  sectionTitle: { fontSize: fs.base, color: c.text, ...type(700) },
  sectionSub: { fontSize: fs.xs, color: c.muted, ...type(400) },
  label: { fontSize: fs.sm, color: c.text2, ...type(600) },
  note: { fontSize: fs.base, color: c.text, lineHeight: 21, ...type(400) },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: c.subtle,
  },
  fileName: { fontSize: fs.sm, color: c.ink, ...type(600) },
  kind: { color: c.muted, ...type(400) },
  dl: {
    maxWidth: '38%',
    fontSize: fs.xs,
    color: c.ink,
    borderWidth: 1,
    borderColor: c.lineStrong,
    borderRadius: radius,
    paddingHorizontal: 8,
    paddingVertical: 4,
    ...type(600),
  },
  thumb: {
    width: 72,
    height: 44,
    backgroundColor: '#000',
    borderRadius: radius,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,.55)',
  },
  item: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.subtle, gap: 4 },
  who: { fontSize: fs.sm, color: c.text, flexShrink: 1, ...type(700) },
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
  pick: {
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.lineStrong,
    borderRadius: radius,
    paddingHorizontal: 12,
    backgroundColor: c.subtle,
  },
  pickBtn: { maxWidth: '55%', fontSize: fs.sm, color: c.ink, ...type(600) },
  pickName: { flex: 1, fontSize: fs.sm, color: c.muted, ...type(400) },
});
