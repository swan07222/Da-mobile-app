import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import type { BriefPage } from '../../../services/briefs';
import { discardUpload } from '../../../services/files';
import { fmtMinute } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { isSample, sampleJob, sampleNote, uploadSample } from '../../../services/sample';
import type { Pick } from '../../../services/tasks/upload';
import {
  Button,
  FilePick,
  FileRow,
  Flash,
  Input,
  JobLine,
  Pill,
  Said,
  Section,
  words as shared,
  type Tone,
} from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { useDraftText } from '../../hooks/useDraftText';
import { useJobs } from '../../hooks/useJobs';
import type { BriefFiles } from './parts';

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
  files,
  reload,
}: {
  d: BriefPage;
  base: string;
  files: BriefFiles;
  reload: () => void;
}) {
  return (
    <Section title={w('page.brief.teamSample')} sub={w('page.brief.videoOrZipANew')}>
      {d.samples.length ? (
        d.samples.map(s => {
          const [label, tone] = sampleState(s.status);
          const key = `samples-${s.idx}`;
          return (
            <View key={s.idx} style={shared.item}>
              <View style={shared.pills}>
                <Pill tone={tone} text={label} />
                <Text style={shared.time}>{fmtMinute(s.at)}</Text>
              </View>
              <FileRow
                name={s.fileName}
                size={s.size}
                note={s.video ? w('common.video') : 'ZIP'}
                job={files.job(key)}
                onPress={() => files.get(key, `${base}/file/samples/${s.idx}?dl=1`, s.fileName, s.size)}
              />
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
      {d.open && <NewSample brief={d.brief} maxMB={d.maxUploadMB} reload={reload} />}
    </Section>
  );
}

/** Picks a file and sends it with a note. Leaving the brief does not stop it, and coming back shows how far it is */
function NewSample({
  brief,
  maxMB,
  reload,
}: {
  brief: { id: string; title: string };
  maxMB: number;
  reload: () => void;
}) {
  const note = useDraftText(sampleNote(brief.id));
  const [picked, setPicked] = useState<Pick | null>(null);
  const [error, setError] = useState('');
  const alive = useAlive();
  const job = useJobs(sampleJob(brief.id))[0];
  const running = !!job && job.state !== 'over';
  const arrived = job?.state === 'over' && job.message?.kind === 'ok';
  const pick = picked ?? (arrived ? null : (job?.picks?.[0] ?? null));
  // A file that was picked and never sent goes with the screen; one that is sent is the job's
  const loose = useRef('');
  useEffect(() => () => discardUpload(loose.current), []);
  const { sent } = note;
  useEffect(() => {
    if (!arrived) return;
    sent();
    reload();
  }, [arrived, sent, reload]);

  async function choose() {
    // every file is offered and the kind checked after: phones (Huawei, Xiaomi…) often give a ZIP another type, and the
    // picker then greys it out
    const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true }).catch(() => null);
    if (!alive.current) return discardUpload(r?.assets?.[0]?.uri);
    if (!r) return setError(t.storageError);
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    if (!isSample(a.name, a.mimeType)) {
      discardUpload(a.uri);
      return setError(w('page.brief.videoOrZipUpTo', { maxUploadMB: maxMB }));
    }
    setError('');
    if (loose.current) discardUpload(loose.current);
    loose.current = a.uri;
    setPicked({ uri: a.uri, name: a.name, size: a.size || 0, modified: a.lastModified || 0 });
  }
  function send() {
    if (!pick) return;
    loose.current = '';
    setPicked(null);
    void uploadSample(brief, pick, note.text);
  }

  return (
    <View style={{ gap: 8, marginTop: 6 }}>
      <Text style={shared.label}>{w('page.brief.uploadATeamSample')}</Text>
      {!!error && <Flash kind="bad" text={error} />}
      {job?.state === 'over' && !picked && <Said message={job.message} />}
      {running ? (
        <JobLine job={job} />
      ) : (
        <>
          <FilePick
            icon="upload"
            label={w('ui.FilePick.chooseFile')}
            empty={w('ui.FilePick.noFileChosen')}
            file={pick}
            onPress={choose}
          />
          <Text style={shared.meta}>{w('page.brief.videoOrZipUpTo', { maxUploadMB: maxMB })}</Text>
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
            disabled={!pick}
            style={{ alignSelf: 'flex-start' }}
          />
        </>
      )}
    </View>
  );
}
