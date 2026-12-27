import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtBytes } from '../../services/format';
import { t } from '../../services/i18n';
import { type Job, stopJob } from '../../services/jobs';
import { c, fs, r, type } from '../theme';
import { Progress } from './Feedback';
import { Icon } from './Icon';
import { jobNote } from './JobLine';
import { SiteImage } from './SiteImage';

/**
 * A file of the site: its name and size, or how far it is while it comes (ui/hooks/useFiles.ts). thumb: the address of a
 * video's picture; play, look: a tap plays it, or shows it, instead of fetching it; note: said beside the size
 */
export function FileRow({
  name,
  size,
  note,
  job,
  thumb,
  play,
  look,
  onPress,
}: {
  name: string;
  size?: number;
  note?: string;
  job?: Job;
  thumb?: string;
  play?: boolean;
  look?: boolean;
  onPress: () => void;
}) {
  const coming = !!job && job.state !== 'over';
  const failed = job?.state === 'over' ? job.message?.text : '';
  const about = [size ? fmtBytes(size) : '', note].filter(Boolean).join(' · ');
  return (
    <View style={st.row}>
      <Pressable
        accessibilityRole="button"
        disabled={coming}
        onPress={onPress}
        style={({ pressed }) => [st.open, pressed && { backgroundColor: c.hover }]}
      >
        {thumb ? (
          <View style={st.thumb}>
            <SiteImage path={thumb} style={StyleSheet.absoluteFill} />
            <View style={st.dot}>
              <Icon name="play" size={14} color="#fff" />
            </View>
          </View>
        ) : (
          <Icon name={play ? 'play' : look ? 'image' : 'file'} size={20} color={c.muted} />
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.name} numberOfLines={2}>
            {name}
          </Text>
          {coming ? (
            <>
              <Progress pct={job.pct} warn={!!job.retryIn} />
              <Text style={st.about}>{jobNote(job) || `${job.pct}%`}</Text>
            </>
          ) : (
            (!!failed || !!about) && <Text style={[st.about, !!failed && { color: c.bad }]}>{failed || about}</Text>
          )}
        </View>
        {!coming && !play && !look && <Icon name="download" size={18} color={c.ink} />}
      </Pressable>
      {coming && (
        <Pressable
          onPress={() => stopJob(job.id)}
          style={st.stop}
          accessibilityRole="button"
          accessibilityLabel={`${t.stop} ${name}`}
        >
          <Icon name="x" size={18} color={c.muted} />
        </Pressable>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: c.subtle },
  open: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  name: { fontSize: fs.sm, color: c.ink, ...type(600) },
  about: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
  stop: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  thumb: {
    width: 72,
    height: 44,
    backgroundColor: '#000',
    borderRadius: r,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,.55)',
  },
});
