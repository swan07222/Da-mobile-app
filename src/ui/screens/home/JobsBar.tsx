import { useIsFocused } from '@react-navigation/native';
import { useEffect, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import { forgetJob, type Job, jobs, onJobs, stopJob } from '../../../services/jobs';
import { go } from '../../../services/notify';
import { Icon, jobNote, offerFile, Progress } from '../../components';
import { c, fs, type } from '../../theme';

/** At most so many rows; the others are counted */
const ROWS = 3;
/** What went well says so for a moment, then makes room (counted only while the bar is in view) */
const SEEN_MS = 8000;

/**
 * Files on their way, above the tabs: they go on wherever the person is in the app (services/jobs.ts). A tap opens the shot,
 * brief or chat a file belongs to, or the file itself once it is here.
 */
export function JobsBar() {
  const list = useSyncExternalStore(onJobs, jobs);
  if (!list.length) return null;
  return (
    <View style={st.bar}>
      {list.slice(0, ROWS).map(job => (
        <JobRow key={job.id} job={job} />
      ))}
      {list.length > ROWS && <Text style={st.more}>+{list.length - ROWS}</Text>}
    </View>
  );
}

function JobRow({ job }: { job: Job }) {
  const { id, file, name, message } = job;
  const over = job.state === 'over';
  const kind = message?.kind;
  const passed = over && !file && kind === 'ok';
  const inView = useIsFocused();
  useEffect(() => {
    if (!passed || !inView) return;
    const timer = setTimeout(() => forgetJob(id), SEEN_MS);
    return () => clearTimeout(timer);
  }, [passed, inView, id]);
  function open() {
    if (over && file) {
      forgetJob(id);
      void offerFile(file, name);
    } else if (job.to) go(job.to); // its screen says how it ended, and forgets it when it closes
  }
  const now = over ? (file ? t.fileReady : message?.text) : jobNote(job);
  const color = over && kind === 'bad' ? c.bad : over && kind === 'warn' ? c.warn : c.text2;
  return (
    <View>
      <View style={st.row}>
        <Pressable
          onPress={open}
          accessibilityRole="button"
          style={({ pressed }) => [st.open, pressed && { opacity: 0.6 }]}
        >
          <Icon name={passed ? 'check' : job.upload ? 'upload' : 'download'} size={18} color={color} />
          <View style={{ flex: 1 }}>
            <Text style={st.name} numberOfLines={1}>
              {job.title ? `${job.title} · ${name}` : name}
            </Text>
            <Text style={[st.now, { color }]} numberOfLines={2}>
              {now || `${job.upload ? t.sending : t.downloading} ${job.pct}%`}
            </Text>
          </View>
        </Pressable>
        {job.state !== 'checking' && (
          <Pressable
            onPress={() => (over ? forgetJob(id) : stopJob(id))}
            style={st.close}
            accessibilityRole="button"
            accessibilityLabel={`${over ? w('common.close') : t.stop} ${name}`}
          >
            <Icon name="x" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      {!over && <Progress pct={job.pct} warn={!!job.retryIn} />}
    </View>
  );
}

const st = StyleSheet.create({
  bar: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  open: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: fs.sm, color: c.text, ...type(600) },
  now: { fontSize: fs.xs, lineHeight: 17, ...type(400) },
  more: { fontSize: fs.xs, color: c.muted, paddingVertical: 4, ...type(600, true) },
});
