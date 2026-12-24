import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { postForm } from '../../../services/api';
import type { BriefPage } from '../../../services/briefs';
import { appendFile, discardUpload } from '../../../services/files';
import { fmtBytes, fmtTimeFull } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Button, FilePick, Input, Pill, Progress, type Tone } from '../../components';
import { useAlive } from '../../hooks/useAlive';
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
  const [sampleNote, setSampleNote] = useState('');
  const [pick, setPick] = useState<{ uri: string; name: string; size: number; mime: string } | null>(null);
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
  );
}

const st = StyleSheet.create({
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
