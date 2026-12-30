// An icon or a GIF sent alone (services/chat/icons.ts largeOf): large, without a bubble around it
import { useState } from 'react';
import { Image, type ImageLoadEvent, StyleSheet, Text, View } from 'react-native';
import { movingUri } from '../../../services/chat/art';
import { codeOf, gifSize } from '../../../services/chat/icons';
import { SiteImage } from '../../components';
import { useMotion } from '../../components/Motion';
import { useArt } from './useArt';

/** Moving where the app can show that, and not for people who asked their phone for less motion */
export function LargeIcon({ icon }: { icon: string }) {
  const motion = useMotion();
  const { pack } = useArt(motion);
  const [bad, setBad] = useState('');
  const uri = motion ? movingUri(pack, codeOf(icon)) : undefined;
  return (
    <View style={st.icon} accessible accessibilityRole="image" accessibilityLabel={icon}>
      {uri && uri !== bad ? (
        <Image source={{ uri }} style={st.moving} fadeDuration={0} onError={() => setBad(uri)} />
      ) : (
        <Text style={st.glyph} allowFontScaling={false}>
          {icon}
        </Text>
      )}
    </View>
  );
}

// The size a GIF had when it was last shown: it comes back in the list without a jump
const sizes = new Map<string, { width: number; height: number }>();

/** path: of a message on the site; uri: of one on its way */
export function LargeGif({ path, uri, name }: { path?: string; uri?: string; name: string }) {
  const key = path ?? uri ?? '';
  const [size, setSize] = useState(() => sizes.get(key) ?? gifSize({ width: 0, height: 0 }));
  const shown = {
    style: size,
    resizeMode: 'contain' as const,
    accessible: true,
    accessibilityLabel: name,
    onLoad: (e: ImageLoadEvent) => {
      const next = gifSize(e.nativeEvent.source);
      sizes.set(key, next);
      setSize(next);
    },
  };
  // (never the site's small copy, ?thumb=1: that one stands still)
  return path ? <SiteImage path={path} {...shown} /> : <Image source={{ uri }} {...shown} />;
}

const st = StyleSheet.create({
  icon: { width: 128, height: 128, alignItems: 'center', justifyContent: 'center' },
  moving: { width: 128, height: 128 },
  glyph: { fontSize: 92, lineHeight: 120, textAlign: 'center' },
});
