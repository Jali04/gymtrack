// Kleine Bewegungen. Reanimated springt bei „Bewegung reduzieren“ von selbst gleich ans Ende.
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, type PropsWithChildren } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { radius, useColors } from './theme';

/** Federt einmal, wenn `on` wahr wird. Beim ersten Zeigen bleibt es ruhig, außer mit `atStart`. */
export function Pop({ on, atStart, style, children }: PropsWithChildren<{ on: boolean; atStart?: boolean; style?: StyleProp<ViewStyle> }>) {
  const scale = useSharedValue(1);
  const before = useRef(on && !atStart);
  useEffect(() => {
    if (on && !before.current) scale.value = withSequence(withTiming(0.8, { duration: 60 }), withTiming(1.14, { duration: 100 }), withTiming(1, { duration: 80 }));
    before.current = on;
  }, [on, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

/** Fläche hinter einer Zeile, die weich ein- und ausblendet. */
export function Tint({ on, color }: { on: boolean; color: string }) {
  const shown = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(on ? 1 : 0, { duration: 180 });
  }, [on, shown]);
  const animated = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color }, animated]} />;
}

/** Rand einer Karte, der bei jeder neuen Zahl in `count` kurz aufleuchtet. */
export function Flash({ count }: { count: number }) {
  const c = useColors();
  const shown = useSharedValue(0);
  useEffect(() => {
    if (count) shown.value = withSequence(withTiming(1, { duration: 80 }), withTiming(0, { duration: 700 }));
  }, [count, shown]);
  const animated = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderWidth: 2, borderColor: c.accentText, borderRadius: radius.card, borderCurve: 'continuous' }, animated]}
    />
  );
}

/** Balken von links. `part` von 0 bis 1; `linear` für Zeit, die läuft. */
export function Fill({ part, color, duration = 250, linear }: { part: number; color: string; duration?: number; linear?: boolean }) {
  const filled = Math.min(1, Math.max(0, part));
  const width = useSharedValue(filled);
  useEffect(() => {
    width.value = withTiming(filled, { duration, easing: linear ? Easing.linear : Easing.out(Easing.quad) });
  }, [filled, duration, linear, width]);
  const animated = useAnimatedStyle(() => ({ width: `${width.value * 100}%` }));
  return <Animated.View style={[{ height: '100%', borderRadius: radius.field, backgroundColor: color }, animated]} />;
}

/** Säule, die beim ersten Zeigen von unten wächst. */
export function Column({ height, style }: { height: number; style?: StyleProp<ViewStyle> }) {
  const shown = useSharedValue(0);
  // Die Tabs stehen schon bereit, bevor man sie öffnet.
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) shown.value = withTiming(height, { duration: 350, easing: Easing.out(Easing.quad) });
  }, [height, shown, focused]);
  const animated = useAnimatedStyle(() => ({ height: shown.value }));
  return <Animated.View style={[style, animated]} />;
}
