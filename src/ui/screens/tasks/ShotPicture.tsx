import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtDur } from '../../../services/format';
import { w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import type { RowData } from '../../../services/tasks/workbench';
import { Icon, SiteImage } from '../../components';
import { fs, r as radius, type } from '../../theme';

/** The clip's first picture. A tap plays the site's small copy of the clip, which everyone in the group may watch */
export function ShotPicture({ r, base }: { r: RowData; base: string }) {
  if (!r.video) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={w('workbench.Row.preview', { name: r.file })}
      onPress={() => go({ name: 'Video', params: { path: `${base}/preview`, title: r.file } })}
      style={({ pressed }) => [st.box, pressed && { opacity: 0.85 }]}
    >
      {r.thumb && <SiteImage path={`${base}/thumb`} style={StyleSheet.absoluteFill} resizeMode="contain" />}
      <View style={st.play}>
        <Icon name="play" size={30} color="#fff" />
      </View>
      {r.durationSec > 0 && <Text style={st.length}>{fmtDur(r.durationSec)}</Text>}
    </Pressable>
  );
}

// Always on black, like every video
const st = StyleSheet.create({
  box: {
    aspectRatio: 16 / 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius,
    backgroundColor: '#0a0a0a',
    overflow: 'hidden',
  },
  play: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  length: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.65)',
    fontSize: fs.xs,
    ...type(600, true),
  },
});
