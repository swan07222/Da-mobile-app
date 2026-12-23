import { type ReactNode, useEffect, useState } from 'react';
import { AppState, Image, type ImageSourcePropType, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { lang } from '../../services/i18n';
import { type Festival, festivalAt, festivals, watchFestival } from '../festivals';

// Metro discovers only literal image paths. Keep all artwork available offline.
const paintings: Record<Festival, ImageSourcePropType> = {
  newYear: require('../../../assets/festivals/newYear.png'),
  laba: require('../../../assets/festivals/laba.png'),
  little: require('../../../assets/festivals/little.png'),
  eve: require('../../../assets/festivals/eve.png'),
  spring: require('../../../assets/festivals/spring.png'),
  lantern: require('../../../assets/festivals/lantern.png'),
  dragonHead: require('../../../assets/festivals/dragonHead.png'),
  women: require('../../../assets/festivals/women.png'),
  arbor: require('../../../assets/festivals/arbor.png'),
  qingming: require('../../../assets/festivals/qingming.png'),
  labour: require('../../../assets/festivals/labour.png'),
  youth: require('../../../assets/festivals/youth.png'),
  children: require('../../../assets/festivals/children.png'),
  boat: require('../../../assets/festivals/boat.png'),
  qixi: require('../../../assets/festivals/qixi.png'),
  zhongyuan: require('../../../assets/festivals/zhongyuan.png'),
  teachers: require('../../../assets/festivals/teachers.png'),
  moon: require('../../../assets/festivals/moon.png'),
  national: require('../../../assets/festivals/national.png'),
  ninth: require('../../../assets/festivals/ninth.png'),
  winter: require('../../../assets/festivals/winter.png'),
};

export function FestivalBanner({ compact = false, children }: { compact?: boolean; children?: ReactNode }) {
  const { height } = useWindowDimensions();
  const [id, setId] = useState<Festival | undefined>(() => festivalAt(Date.now()));
  useEffect(() => {
    const clock = watchFestival(setId);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') clock.refresh();
    });
    return () => {
      subscription.remove();
      clock.stop();
    };
  }, []);
  if (!id || (compact && height < 500)) return children ?? null;
  const [zh, en, verse, backgroundColor] = festivals[id];
  const chinese = lang === 'zh';
  return (
    <View pointerEvents="none" style={[st.banner, compact && st.inset, { backgroundColor }]}>
      <Image style={st.painting} source={paintings[id]} accessible={false} resizeMode="stretch" />
      <View style={st.caption}>
        <Text style={[st.title, chinese && st.chinese]}>{chinese ? zh : en}</Text>
        <Text style={st.verse} accessibilityLanguage="zh-CN">
          {chinese ? verse : zh}
        </Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  banner: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    borderRadius: 10,
    overflow: 'hidden',
    marginVertical: 8,
    flexDirection: 'row-reverse',
    alignItems: 'center',
  },
  inset: { width: '93%' },
  painting: { width: '60%', aspectRatio: 2.24 },
  caption: {
    width: '51%',
    marginRight: '-11%',
    paddingLeft: '5%',
    paddingVertical: 8,
    justifyContent: 'center',
    gap: 4,
  },
  title: { color: '#fff9ea', fontSize: 16, fontWeight: '700' },
  chinese: { fontSize: 23, letterSpacing: 2 },
  verse: { color: '#ffe9c3', fontSize: 12, letterSpacing: 0.5 },
});
