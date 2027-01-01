// Kleine Bewegungen. Reanimated springt bei „Bewegung reduzieren“ von selbst gleich ans Ende.
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { radius, RECORD, useColors } from './theme';
import { useStill } from './useStill';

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

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Bogen auf einem Weg der Länge `length`. Er wächst beim ersten Zeigen und mit jeder Änderung von `part` (0 bis 1). */
export function Sweep({ d, length, part, color, width }: { d: string; length: number; part: number; color: string; width: number }) {
  const filled = Math.min(1, Math.max(0, part));
  const shown = useSharedValue(0);
  const focused = useIsFocused();
  useEffect(() => {
    if (focused) shown.value = withTiming(filled, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [filled, shown, focused]);
  // Ein runder Strich ohne Länge bliebe sonst als Punkt stehen.
  const animated = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - shown.value), strokeOpacity: shown.value > 0.002 ? 1 : 0 }));
  return <AnimatedPath d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={[length, length]} animatedProps={animated} />;
}

const SHINE = 140;

/** Goldener Schein, der einmal über eine Zeile zieht, wenn `on` wahr wird. Beim ersten Zeigen bleibt es ruhig. */
export function Shine({ on }: { on: boolean }) {
  const [width, setWidth] = useState(0);
  const x = useSharedValue(-SHINE);
  const before = useRef(on);
  useEffect(() => {
    if (on && !before.current) {
      x.value = -SHINE;
      x.value = withTiming(width, { duration: 900, easing: Easing.inOut(Easing.quad) });
    }
    before.current = on;
  }, [on, width, x]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View pointerEvents="none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {on && (
        <Animated.View style={[{ width: SHINE, height: '100%' }, animated]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="shine" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={RECORD} stopOpacity={0} />
                <Stop offset="0.5" stopColor={RECORD} stopOpacity={0.7} />
                <Stop offset="1" stopColor={RECORD} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#shine)" />
          </Svg>
        </Animated.View>
      )}
    </View>
  );
}

/** Läuft einmal weich von 0 bis 1, für Zahlen und Linien. Bei „Bewegung reduzieren“ sofort 1. */
export function useProgress(duration: number, delay = 0): number {
  const still = useStill();
  const [part, setPart] = useState(0);
  useEffect(() => {
    if (still) return;
    let frame = 0;
    const from = Date.now() + delay;
    const step = () => {
      const linear = Math.min(1, Math.max(0, (Date.now() - from) / duration));
      setPart(1 - (1 - linear) ** 3);
      if (linear < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [still, duration, delay]);
  return still ? 1 : part;
}
