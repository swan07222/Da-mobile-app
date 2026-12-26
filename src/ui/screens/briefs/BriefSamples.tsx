import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../../services/api';
import { beginTransfer } from '../../../services/background';
import type { BriefPage } from '../../../services/briefs';
import { discardUpload } from '../../../services/files';
import { fmtBytes, fmtTimeFull } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { type SampleFile, sendSample } from '../../../services/sample';
import { Stopped } from '../../../services/tasks/upload';
import { Button, FilePick, Input, Pill, Progress, type Tone } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { useDraftText } from '../../hooks/useDraftText';
import { c, type } from '../../theme';
import { type Act, type Message, Section, st as shared } from './parts';
import type { BriefFiles } from './useBriefFiles';

const sampleState = (s: string): [string, Tone] =>
  s === 'selected'
    ? [w('briefs.parts.selected'), 'pass']
    : s === 'rejected'
      ? [w('briefs.parts.notUsed'), 'bad']
      : s === 'superseded'
        ? [w('briefs.parts.superseded'), 'closed']
        : [w('briefs.parts.received'), 'info'];

/** The team's samples with their states, and the upload of a new one while the brief is open */
export function BriefSamples({
  d,
  base,
  busy,
  act,
  setMsg,
  files,
}: {
  d: BriefPage;
  base: string;
  busy: string;
  act: Act;
  setMsg: (m: Message | null) => void;
  files: BriefFiles;
}) {
  const { getting, getFile } = files;
  const note = useDraftText(`sample:${d.brief.id}`);
  const [pick, setPick] = useState<SampleFile | null>(null);
  const [up, setUp] = useState<{ pct: number; said?: string } | null>(null);
  const stop = useRef<AbortController | null>(null);
  const uploading = useRef('');
  useEffect(
    () => () => {
      if (pick?.uri !== uploading.current) discardUpload(pick?.uri);
    },
    [pick?.uri],
  );
  const alive = useAlive();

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
      setMsg({ ok: false, text: w('page.brief.videoOrZipUpTo', { maxUploadMB: d.maxUploadMB }) });
      return;
    }
    setMsg(null);
    const mime = video ? (a.mimeType && /^video\//.test(a.mimeType) ? a.mimeType : 'video/mp4') : 'application/zip';
    setPick({ uri: a.uri, name: a.name, size: a.size || 0, modified: a.lastModified || 0, mime });
  }
  /** Goes on when the brief is left; stopped or cut off, the same file continues where it was */
  const send = () =>
    pick &&
    act('sample', async () => {
      const ctrl = new AbortController();
      stop.current = ctrl;
      uploading.current = pick.uri;
      setUp({ pct: 0 });
      let lease: Awaited<ReturnType<typeof beginTransfer>> | undefined;
      try {
        lease = await beginTransfer(ctrl, true, false).catch(e => {
          // another file is on its way: its own words
          throw new ApiError(409, 'busy', String((e as Error).message));
        });
        await sendSample(base, pick, note.text.trim(), ctrl.signal, p => {
          const pct = p.total ? Math.floor((p.received / p.total) * 100) : 0;
          lease?.progress(pct);
          const said = p.retryIn
            ? w('workbench.QuickUpload.droppedWaiting', { s: p.retryIn })
            : p.resumedFrom
              ? w('workbench.QuickUpload.resuming', { done: fmtBytes(p.resumedFrom), total: fmtBytes(p.total) })
              : undefined;
          if (alive.current) setUp({ pct, said });
        });
      } catch (e) {
        if (e instanceof Stopped) throw new ApiError(400, 'stopped', w('workbench.QuickUpload.cancelledResume'));
        throw e;
      } finally {
        lease?.finish();
        stop.current = null;
        uploading.current = '';
        if (alive.current) setUp(null);
        else discardUpload(pick.uri);
      }
      note.sent();
      setPick(null);
      return w('page.brief.sampleUploaded');
    });

  return (
    <Section title={w('page.brief.teamSample')} sub={w('page.brief.videoOrZipANew')}>
      {d.samples.length ? (
        d.samples.map(s => {
          const [label, tone] = sampleState(s.status);
          return (
            <View key={s.idx} style={shared.item}>
              <View style={shared.pills}>
                <Text style={shared.who} numberOfLines={1}>
                  {s.fileName}
                </Text>
                <Pill tone={tone} text={label} />
                <Text style={shared.time}>{fmtTimeFull(s.at)}</Text>
              </View>
              <Text style={shared.meta}>
                <Text style={st.link} onPress={() => !getting && getFile('samples', { idx: s.idx, name: s.fileName })}>
                  {w('page.brief.downloadSample')}
                </Text>
                {'   '}
                {fmtBytes(s.size)}
                {'   '}
                {s.video ? w('common.video') : 'ZIP'}
              </Text>
              {getting?.key === `samples-${s.idx}` && <Progress pct={Math.floor(getting.p * 100)} />}
              {!!s.note && <Text style={shared.note}>{s.note}</Text>}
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
          <Text style={shared.label}>{w('page.brief.uploadATeamSample')}</Text>
          <FilePick
            icon="upload"
            label={w('ui.FilePick.chooseFile')}
            empty={w('ui.FilePick.noFileChosen')}
            file={pick}
            onPress={choose}
            disabled={!!busy}
          />
          <Text style={shared.meta}>{w('page.brief.videoOrZipUpTo', { maxUploadMB: d.maxUploadMB })}</Text>
          <Text style={shared.label}>{w('page.brief.noteOptional')}</Text>
          <Input
            maxLength={500}
            value={note.text}
            onChangeText={note.change}
            placeholder={w('page.brief.approachScheduleEstimateEtc')}
          />
          <Button
            title={w('page.brief.uploadSample')}
            onPress={send}
            busy={busy === 'sample'}
            disabled={!pick}
            style={{ alignSelf: 'flex-start' }}
          />
          {up && (
            <View style={{ gap: 6 }}>
              <Progress pct={up.pct} />
              <Text style={shared.meta}>
                {up.pct}%{up.said ? ` · ${up.said}` : ''}
              </Text>
              <Button
                kind="ghost"
                small
                title={t.stop}
                onPress={() => stop.current?.abort()}
                style={{ alignSelf: 'flex-start' }}
              />
            </View>
          )}
        </View>
      )}
    </Section>
  );
}

const st = StyleSheet.create({
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
