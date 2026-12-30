import { Image, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { dark } from '../theme';

// Keep the original logo's layout box. Dark assets include transparent margins for the mark's glow and the name's plate.
export function CompanyLogo({
  style,
  accessibilityLabel,
  mark = false,
}: {
  style: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  mark?: boolean;
}) {
  const source = mark
    ? dark
      ? require('../../../assets/brand-dark.png')
      : require('../../../assets/logo.png')
    : dark
      ? require('../../../assets/wordmark-dark.png')
      : require('../../../assets/logo-wordmark.png');
  return (
    <View style={style} pointerEvents="none">
      <Image
        source={source}
        style={[st.image, dark && (mark ? st.mark : st.wordmark)]}
        fadeDuration={0}
        resizeMode="contain"
        accessible={!!accessibilityLabel}
        accessibilityLabel={accessibilityLabel}
      />
    </View>
  );
}

const st = StyleSheet.create({
  image: { position: 'absolute', width: '100%', height: '100%' },
  mark: { width: '150%', height: '150%', left: '-25%', top: '-25%' },
  wordmark: { width: '133.03%', height: '168.75%', left: '-16.515%', top: '-34.375%' },
});
