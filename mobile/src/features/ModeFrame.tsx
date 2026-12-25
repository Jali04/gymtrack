// Farbiger Rand um den Bildschirm, solange Krank, Urlaub oder Deload eingetragen ist.
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, FadeOut, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { absenceOn, dayKey } from '../core/ease';
import { fullLibrary, showsModeFrame, useApp } from '../state/store';
import { useColors } from '../ui/theme';
import { useToday } from '../ui/useToday';
import { ABSENCE_COLOR } from './absence';
import { displayRadius } from './display';

export function ModeFrame() {
  const on = useApp(showsModeFrame);
  const library = useApp(fullLibrary);
  const today = useToday();
  const mode = on ? absenceOn(library, dayKey(today.getTime()))?.mode : undefined;
  const c = useColors();
  if (!mode) return null;
  const color = c[ABSENCE_COLOR[mode]];
  const away = mode === 'vacation' || mode === 'travel';
  return (
    <Animated.View
      // Beim Wechsel, zum Beispiel von Krank zu Deload, blendet auch die Farbe über.
      key={mode}
      entering={FadeIn.duration(300)}
      exiting={FadeOut.duration(300)}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}>
      <Edge id="a" from={color} to={away ? c.purple : color} />
      {away && <Drift><Edge id="b" from={c.purple} to={color} /></Drift>}
    </Animated.View>
  );
}

/** „Bewegung reduzieren“, auch wenn es erst umgestellt wird, während die App läuft. Reanimated merkt sich nur den Stand beim Start. */
function useStill() {
  const [still, setStill] = useState(useReducedMotion());
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);
  return still;
}

/** Blendet den zweiten Verlauf langsam ein und aus. So wandern Blau und Lila am Rand entlang. */
function Drift({ children }: { children: React.ReactNode }) {
  const shown = useSharedValue(0);
  const still = useStill();
  // Unter dem Training oder einer anderen Seite sieht den Rand niemand.
  const focused = useIsFocused();
  useEffect(() => {
    if (still || !focused) return;
    shown.value = withRepeat(withTiming(1, { duration: 6000, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never }), -1, true, undefined, ReduceMotion.Never);
    return () => {
      cancelAnimation(shown);
      shown.value = withTiming(0, { duration: 300 });
    };
  }, [still, focused, shown]);
  const animated = useAnimatedStyle(() => ({ opacity: shown.value }));
  return <Animated.View style={[StyleSheet.absoluteFill, animated]}>{children}</Animated.View>;
}

/** Viele zarte Linien übereinander ergeben einen Schein ohne sichtbare Stufen. */
const GLOW = [10, 13, 16, 19, 22, 25, 28];

/** Die Linien liegen genau auf dem Bildschirmrand, zu sehen ist je die innere Hälfte. */
function Edge({ id, from, to }: { id: string; from: string; to: string }) {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const rx = Platform.OS === 'ios' ? displayRadius(top) : 0;
  const line = { x: 0, y: 0, width, height, rx, fill: 'none', stroke: `url(#mode-${id})` };
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={`mode-${id}`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      {GLOW.map((strokeWidth) => <Rect key={strokeWidth} {...line} strokeWidth={strokeWidth} strokeOpacity={0.045} />)}
      <Rect {...line} strokeWidth={6} strokeOpacity={0.8} />
    </Svg>
  );
}
