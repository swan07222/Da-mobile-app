import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, useAnimatedValue } from 'react-native';

const Motion = createContext(false);
export const useMotion = () => useContext(Motion);

export function MotionProvider({ children }: { children: ReactNode }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let pending = true;
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', reduced => {
      pending = false;
      setAllowed(!reduced);
    });
    AccessibilityInfo.isReduceMotionEnabled()
      .then(reduced => {
        if (pending) setAllowed(!reduced);
      })
      .catch(() => {});
    return () => {
      pending = false;
      sub.remove();
    };
  }, []);
  return <Motion.Provider value={allowed}>{children}</Motion.Provider>;
}

/** A short entrance that never holds up navigation or waits for the network. */
export function Enter({ children }: { children: ReactNode }) {
  const enabled = useMotion();
  const amount = useAnimatedValue(enabled ? 0 : 1);
  useEffect(() => {
    if (!enabled) {
      amount.setValue(1);
      return;
    }
    const animation = Animated.timing(amount, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [enabled, amount]);
  return (
    <Animated.View
      style={{
        flex: 1,
        opacity: amount.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
        transform: [{ translateY: amount.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
