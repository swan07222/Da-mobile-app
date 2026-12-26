import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  useAnimatedValue,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t, w } from '../../services/i18n';
import { fs, type } from '../theme';
import { contained, limit, moved, type Placement, type Size, WHOLE } from '../zoom';
import { Icon } from './Icon';
import { useMotion } from './Motion';
import { SiteImage } from './SiteImage';

export type Viewed = { path: string; title: string };
const DOUBLE_TAP_MS = 280;
const TAP_MOVE = 10;
const CLOSE_DRAG = 110;
const CLOSER = 2.5;

/**
 * A picture of the site over the whole screen: pinch or double tap to enlarge, drag to look around, drag down to close.
 * onShare: hands the original to another app, for a picture that may be kept
 */
export function ImageViewer({
  image,
  onClose,
  onShare,
}: {
  image: Viewed | null;
  onClose: () => void;
  onShare?: () => void;
}) {
  const motion = useMotion();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={!!image}
      transparent
      animationType={motion ? 'fade' : 'none'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
      supportedOrientations={['portrait', 'landscape']}
    >
      <View style={st.back} accessibilityViewIsModal>
        {image && <Zoomable key={image.path} image={image} onClose={onClose} />}
        <View style={[st.bar, { paddingTop: insets.top + 4 }]} pointerEvents="box-none">
          <Text style={st.title} numberOfLines={1}>
            {image?.title}
          </Text>
          {onShare && (
            <Pressable onPress={onShare} style={st.button} accessibilityRole="button" accessibilityLabel={t.openZip}>
              <Icon name="download" size={22} color="#fff" />
            </Pressable>
          )}
          <Pressable
            onPress={onClose}
            style={st.button}
            accessibilityRole="button"
            accessibilityLabel={w('common.close')}
          >
            <Icon name="x" size={24} color="#fff" />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

type Touches = { count: number; x: number; y: number; apart: number };

function Zoomable({ image, onClose }: { image: Viewed; onClose: () => void }) {
  const motion = useMotion();
  const frame = useWindowDimensions();
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const natural = useRef<Size | null>(null);
  const x = useAnimatedValue(0);
  const y = useAnimatedValue(0);
  const scale = useAnimatedValue(1);

  // The gestures are made once and reach this render's values
  const latest = useRef({ frame, motion, onClose });
  latest.current = { frame, motion, onClose };
  const responder = useMemo(() => {
    let now: Placement = WHOLE;
    let from: Placement = WHOLE;
    let start: Touches | null = null;
    let travelled = 0;
    let pinched = false;
    let lastTap = 0;
    const put = (p: Placement) => {
      now = p;
      x.setValue(p.x);
      y.setValue(p.y);
      scale.setValue(p.scale);
    };
    const settle = (p: Placement) => {
      const { frame, motion } = latest.current;
      const to = limit(p, contained(natural.current, frame), frame);
      if (!motion) return put(to);
      now = to;
      const move = (value: Animated.Value, toValue: number) =>
        Animated.timing(value, { toValue, duration: 160, useNativeDriver: false, isInteraction: false });
      Animated.parallel([move(x, to.x), move(y, to.y), move(scale, to.scale)]).start();
    };
    const read = (touches: readonly { pageX: number; pageY: number }[]): Touches => {
      const { width, height } = latest.current.frame;
      const [a, b = a] = touches;
      return {
        count: Math.min(2, touches.length),
        x: (a.pageX + b.pageX) / 2 - width / 2,
        y: (a.pageY + b.pageY) / 2 - height / 2,
        apart: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY),
      };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: e => {
        x.stopAnimation();
        y.stopAnimation();
        scale.stopAnimation();
        travelled = 0;
        pinched = false;
        from = now;
        start = read(e.nativeEvent.touches);
      },
      onPanResponderMove: (e, g) => {
        const touches = e.nativeEvent.touches;
        if (!touches.length) return;
        const at = read(touches);
        // A finger more or less: go on from where the picture is now
        if (!start || at.count !== start.count) {
          from = now;
          start = at;
          return;
        }
        travelled = Math.max(travelled, Math.hypot(g.dx, g.dy));
        if (at.count === 2) pinched = true;
        put(moved(from, start, at, at.count === 2 && start.apart > 0 ? at.apart / start.apart : 1));
      },
      onPanResponderRelease: (_, g) => {
        if (!pinched && travelled < TAP_MOVE) {
          const time = Date.now();
          const twice = time - lastTap < DOUBLE_TAP_MS;
          lastTap = twice ? 0 : time;
          if (!twice || !start) return settle(now);
          return settle(from.scale > 1 ? WHOLE : moved(WHOLE, start, start, CLOSER));
        }
        if (!pinched && from.scale === 1 && g.dy > CLOSE_DRAG && g.dy > Math.abs(g.dx)) return latest.current.onClose();
        settle(now);
      },
      onPanResponderTerminate: () => settle(now),
    });
  }, [x, y, scale]);

  // The phone was turned: all of the picture again
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new size of the screen is the reason to run
  useEffect(() => {
    x.setValue(0);
    y.setValue(0);
    scale.setValue(1);
  }, [frame.width, frame.height, x, y, scale]);

  return (
    <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ translateX: x }, { translateY: y }, { scale }], opacity: state === 'ready' ? 1 : 0 },
        ]}
      >
        <SiteImage
          key={attempt}
          path={image.path}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          accessible
          accessibilityRole="image"
          accessibilityLabel={image.title}
          onLoad={e => {
            const { width, height } = e.nativeEvent.source;
            natural.current = { width, height };
            setState('ready');
          }}
          onFail={() => setState('failed')}
        />
      </Animated.View>
      {state === 'loading' && <ActivityIndicator size="large" color="#fff" style={StyleSheet.absoluteFill} />}
      {state === 'failed' && (
        <View style={[StyleSheet.absoluteFill, st.failed]}>
          <Text style={st.failedText}>{t.imageFailed}</Text>
          <Pressable
            accessibilityRole="button"
            style={st.again}
            onPress={() => {
              setState('loading');
              setAttempt(n => n + 1);
            }}
          >
            <Text style={st.againText}>{t.retry}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

// Always on black, in light and dark alike
const st = StyleSheet.create({
  back: { flex: 1, backgroundColor: '#000' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 4,
    paddingBottom: 4,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  title: { flex: 1, color: '#fff', fontSize: fs.sm, ...type(600) },
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  failed: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  failedText: { color: '#fff', fontSize: fs.base, textAlign: 'center', ...type(400) },
  again: {
    minHeight: 48,
    paddingHorizontal: 20,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#fff',
    borderRadius: 8,
  },
  againText: { color: '#fff', fontSize: fs.base, ...type(600) },
});
