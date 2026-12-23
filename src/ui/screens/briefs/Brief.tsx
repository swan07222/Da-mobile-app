// One brief (website pages/brief.tsx): its note, attachments (documents, demo videos, example results), my comments with the
// comment box, and the team's samples with their states and the upload. Briefs are published by dispatch on the website;
// leads only comment and send samples.
import { useHeaderHeight } from '@react-navigation/elements';
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText, page, postForm } from '../../../services/api';
import type { Att, BriefPage } from '../../../services/briefs';
import { appendFile, discardUpload, download, localFile, share } from '../../../services/files';
import { fmtBytes, fmtTimeFull } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Button, Empty, FilePick, Flash, Input, KeyboardScreen, Pill, Progress, type Tone } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { c, fs, title as titleType, type } from '../../theme';
import { BriefFile } from './BriefFile';
import { noClient, Section, st as shared } from './parts';

const sampleState = (s: string): [string, Tone] =>
  s === 'selected'
    ? [w('briefs.parts.selected'), 'pass']
    : s === 'rejected'
      ? [w('briefs.parts.notUsed'), 'bad']
      : s === 'superseded'
        ? [w('briefs.parts.superseded'), 'closed']
        : [w('briefs.parts.received'), 'info'];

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
  const alive = useAlive();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const downloading = useRef<AbortController | null>(null);
  useEffect(() => () => downloading.current?.abort(), []);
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
  const file = (kind: string, f: Att) => {
    const key = `${kind}-${f.idx}`;
    return (
      <BriefFile
        key={key}
        file={f}
        thumb={kind === 'demoVideos' ? `${base}/thumb/demoVideos/${f.idx}` : undefined}
        progress={getting?.key === key ? getting.p : undefined}
        onPress={() => !getting && getFile(kind, f)}
      />
    );
  };
  const list = (kind: string, rows: Att[]) =>
    rows.length ? rows.map(f => file(kind, f)) : <Text style={shared.empty}>{w('briefs.parts.none')}</Text>;
  return (
    <KeyboardScreen offset={headerHeight}>
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={[st.h1, titleType]}>
            {d.brief.title}
          </Text>
          <View style={shared.pills}>
            <Pill tone={d.open ? 'info' : 'closed'} text={d.open ? w('common.open2') : w('common.closed')} />
          </View>
          <Text style={shared.lead}>
            {w('common.client2')}
            {d.brief.client || noClient()}
            {d.team ? ` · ${w('page.brief.myTeam')}${d.team}` : ''}
          </Text>
          <Text style={shared.meta}>
            {w('page.brief.published')}
            {fmtTimeFull(d.brief.publishedAt)}
            {d.brief.feedbackUntil ? ` · ${w('common.due')}${d.brief.feedbackUntil}` : ''}
          </Text>
        </View>
        {!!msg && <Flash kind={msg.ok ? 'ok' : 'bad'} text={msg.text} />}
        {!!d.error && <Flash kind="bad" text={d.error} />}
        {!d.open && <Flash kind="bad" text={w('page.brief.thisBriefIsClosedOr')} />}
        {!!d.brief.note && (
          <View style={shared.card}>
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
                <Text style={shared.meta}>
                  <Text style={st.who}>{f.who}</Text> {fmtTimeFull(f.at)}
                </Text>
                <Text selectable style={st.note}>
                  {f.text}
                </Text>
              </View>
            ))
          ) : (
            <Text style={shared.empty}>{w('page.brief.youHaveNotCommentedYet')}</Text>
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
                  <View style={shared.pills}>
                    <Text style={st.who} numberOfLines={1}>
                      {s.fileName}
                    </Text>
                    <Pill tone={tone} text={label} />
                    <Text style={shared.time}>{fmtTimeFull(s.at)}</Text>
                  </View>
                  <Text style={shared.meta}>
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
                    <Text style={shared.meta}>
                      {w('page.brief.noteFromDispatch')}
                      {s.reviewNote}
                    </Text>
                  )}
                </View>
              );
            })
          ) : (
            <Text style={shared.empty}>{w('page.brief.youHaveNotUploadedA')}</Text>
          )}
          {d.open && (
            <View style={{ gap: 8, marginTop: 6 }}>
              <Text style={st.label}>{w('page.brief.uploadATeamSample')}</Text>
              <FilePick
                icon="upload"
                label={w('ui.FilePick.chooseFile')}
                empty={w('ui.FilePick.noFileChosen')}
                file={pick}
                onPress={choose}
                disabled={!!busy}
              />
              <Text style={shared.meta}>{w('page.brief.videoOrZipUpTo', { maxUploadMB: d.maxUploadMB })}</Text>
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
  label: { fontSize: fs.sm, color: c.text2, ...type(600) },
  note: { fontSize: fs.base, color: c.text, lineHeight: 21, ...type(400) },
  item: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.subtle, gap: 4 },
  who: { fontSize: fs.sm, color: c.text, flexShrink: 1, ...type(700) },
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
