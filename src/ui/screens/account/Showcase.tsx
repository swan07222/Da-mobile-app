import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, useAnimatedValue, View } from 'react-native';
import { lang } from '../../../services/i18n';
import { Icon } from '../../components';
import { useMotion } from '../../components/Motion';
import { c, fs, r, type } from '../../theme';

/** The handle stands on a dark and a white picture, the same ones at night */
const BLACK = '#0a0a0a';

const clamp = (n: number) => Math.max(0.08, Math.min(0.92, n));

/** The same soundstage pair as the web sign-in page. Both exposures use the same crop. */
export function Showcase() {
  const motion = useMotion();
  const [width, setWidth] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const split = useAnimatedValue(0.56);
  const [fraction, setFraction] = useState(0.56);
  const start = useRef({ x: 0, y: 0 });
  const touched = useRef(false);
  const zh = lang === 'zh';
  useEffect(() => {
    if (!motion || loaded !== 2 || touched.current) return;
    split.setValue(0.32);
    const reveal = Animated.timing(split, {
      toValue: 0.56,
      duration: 780,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    reveal.start();
    return () => {
      reveal.stop();
      if (!touched.current) split.setValue(0.56);
    };
  }, [motion, loaded, split]);
  function adjust(position: number) {
    touched.current = true;
    const next = clamp(position);
    split.setValue(next);
    setFraction(next);
  }
  const offset = split.interpolate({ inputRange: [0, 1], outputRange: [0, width] });
  // Slide a clipping window and move its image back by the same amount. The camera stays
  // fixed, and the reveal runs on the native driver without recalculating layout each frame.
  const clip = split.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] });
  const compensate = split.interpolate({ inputRange: [0, 1], outputRange: [width, 0] });
  const ready = () => setLoaded(n => n + 1);
  return (
    <View style={s.scene} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 && (
        <>
          <Image
            source={require('../../../../assets/soundstage-clay.webp')}
            style={s.image}
            onLoad={ready}
            fadeDuration={0}
          />
          <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden', transform: [{ translateX: clip }] }]}>
            <Animated.Image
              source={require('../../../../assets/soundstage-plate.webp')}
              style={[s.image, { transform: [{ translateX: compensate }] }]}
              onLoad={ready}
              fadeDuration={0}
            />
          </Animated.View>
          <View pointerEvents="none" style={s.labels}>
            {fraction > 0.28 && <Text style={s.label}>{zh ? '实拍' : 'Plate'}</Text>}
            <View style={{ flex: 1 }} />
            {fraction < 0.72 && <Text style={s.label}>{zh ? '白模' : 'Clay'}</Text>}
          </View>
          <Animated.View pointerEvents="none" style={[s.rule, { left: 0, transform: [{ translateX: offset }] }]}>
            <View style={s.handle}>
              <View style={{ transform: [{ rotate: '180deg' }] }}>
                <Icon name="chevron" size={13} color={BLACK} />
              </View>
              <Icon name="chevron" size={13} color={BLACK} />
            </View>
          </Animated.View>
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="adjustable"
            accessibilityLabel={zh ? '对比摄影棚实拍与白模' : 'Compare soundstage plate and clay render'}
            accessibilityValue={{ min: 8, max: 92, now: Math.round(fraction * 100) }}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={e => adjust(fraction + (e.nativeEvent.actionName === 'increment' ? 0.1 : -0.1))}
            onTouchStart={e => {
              start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
            }}
            onTouchMove={e => {
              const { pageX, pageY, locationX } = e.nativeEvent;
              if (Math.abs(pageX - start.current.x) > Math.abs(pageY - start.current.y) + 4) adjust(locationX / width);
            }}
            onPress={e => adjust(e.nativeEvent.locationX / width)}
          />
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  image: { position: 'absolute', width: '100%', height: '100%' },
  scene: {
    width: '100%',
    aspectRatio: 2.25,
    overflow: 'hidden',
    borderRadius: r,
    backgroundColor: c.subtle,
    marginVertical: 8,
  },
  labels: { position: 'absolute', left: 10, right: 10, bottom: 10, flexDirection: 'row' },
  label: {
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingVertical: 3,
    paddingHorizontal: 7,
    borderRadius: 4,
    color: '#fff',
    fontSize: fs.xs,
    ...type(600),
  },
  rule: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    marginLeft: -1,
    width: 2,
    backgroundColor: BLACK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: BLACK,
    backgroundColor: '#fff',
  },
});
