import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { c, tone, type } from '../theme';
import { SiteImage } from './SiteImage';

/** A person: their photo, else their initials on their own colour (chat Face); ink for the signed-in person (.acct-av) */
export function Avatar({
  id,
  name,
  initials,
  photo,
  size = 40,
  ink,
  online,
}: {
  id?: string;
  name: string;
  initials?: string;
  /** Its path on the site, which shows it only to a signed-in account */
  photo?: string;
  size?: number;
  ink?: boolean;
  online?: boolean;
}) {
  const [brokenPhoto, setBrokenPhoto] = useState<string>();
  const failed = useCallback(() => setBrokenPhoto(photo), [photo]);
  const letters = (initials || (name || '?').trim().slice(0, /[㐀-鿿]/.test(name) ? 1 : 2)).toUpperCase();
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          backgroundColor: ink ? c.ink : tone(id || name || '?'),
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {photo && brokenPhoto !== photo ? (
          <SiteImage path={photo} onFail={failed} style={{ width: size, height: size }} />
        ) : (
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
            style={[{ color: ink ? c.onInk : '#fff', fontSize: Math.round(size * 0.36) }, type(600)]}
          >
            {letters}
          </Text>
        )}
      </View>
      {online && <View style={[s.online, { right: 0, bottom: 0 }]} />}
    </View>
  );
}

const s = StyleSheet.create({
  online: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: c.online,
    borderWidth: 2,
    borderColor: c.surface,
  },
});
