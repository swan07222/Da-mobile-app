import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { siteImage } from '../../../services/api';
import type { Att } from '../../../services/briefs';
import { fmtBytes } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Icon, Progress } from '../../components';
import { c, fs, r as radius, type } from '../../theme';
import { st as shared } from './parts';

/** An attachment of a brief. thumb: the address of a video's picture; progress: 0..1 while it is downloading */
export function BriefFile({
  file,
  thumb,
  progress,
  onPress,
}: {
  file: Att;
  thumb?: string;
  progress?: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [st.file, pressed && { backgroundColor: c.hover }]}
      onPress={onPress}
    >
      {thumb && (
        <View style={st.thumb}>
          <Image source={siteImage(thumb)} style={StyleSheet.absoluteFill} />
          <View style={st.playDot}>
            <Icon name="play" size={14} color="#fff" />
          </View>
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.fileName} numberOfLines={2}>
          {file.name}
        </Text>
        {progress === undefined ? (
          <Text style={shared.meta}>{fmtBytes(file.size)}</Text>
        ) : (
          <Progress pct={Math.floor(progress * 100)} />
        )}
      </View>
      <Text style={st.dl}>{w('common.download')}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: c.subtle,
  },
  fileName: { fontSize: fs.sm, color: c.ink, ...type(600) },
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
});
