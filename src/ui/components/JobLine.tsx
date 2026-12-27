import { StyleSheet, Text, View } from 'react-native';
import { fill, t, w } from '../../services/i18n';
import { type Job, type Message, stopJob } from '../../services/jobs';
import { go } from '../../services/notify';
import { whyText } from '../../services/tasks/words';
import { c, fs, type } from '../theme';
import { Button } from './Button';
import { Flash, Progress } from './Feedback';

/** What is said while a job runs: that it waits for the connection, or what the site answered so far */
export const jobNote = (job: Job) =>
  job.retryIn
    ? job.upload
      ? w('workbench.QuickUpload.droppedWaiting', { s: job.retryIn })
      : fill(t.downloadRetry, { s: job.retryIn })
    : job.message?.text;

/** A file on its way: which one, how far it is, and stop */
export function JobLine({ job }: { job: Job }) {
  const note = jobNote(job);
  return (
    <View style={{ gap: 6 }}>
      <View style={st.row}>
        <Text style={[st.small, { flex: 1 }]} numberOfLines={1}>
          {job.upload ? t.sending : t.downloading} {job.name}
        </Text>
        <Text style={st.pct}>{job.pct}%</Text>
      </View>
      <Progress pct={job.pct} warn={!!job.retryIn} />
      {!!note && <Text style={st.small}>{note}</Text>}
      {job.state === 'running' && (
        <Button kind="ghost" small title={t.stop} onPress={() => stopJob(job.id)} style={{ alignSelf: 'flex-start' }} />
      )}
    </View>
  );
}

/** What was said about a shot or a job, with the way to the guide it asks for. forget: going there answers it */
export function Said({ message, forget }: { message: Message | null | undefined; forget?: () => void }) {
  if (!message) return null;
  const { kind, text, detail, guide } = message;
  return (
    <View>
      <Flash kind={kind} text={text} detail={detail ? whyText(detail) : undefined} />
      {!!guide && (
        <Button
          kind="ghost"
          small
          icon="file"
          title={t.readGuide}
          onPress={() => {
            go({ name: 'Guide', params: { id: guide, title: t.guide } });
            forget?.();
          }}
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  pct: { fontSize: fs.xs, color: c.text2, ...type(600, true) },
});
