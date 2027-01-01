// Die Muskelfigur, die glüht, wo trainiert wurde. Rot = der Körper hat gearbeitet, grüner Rand = heute dran.
// Sie schmückt nur: Welche Muskeln es sind, steht daneben immer auch als Text.
import { useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { Glow, Glows } from '../core/glow';
import { MUSCLE_GROUPS } from '../core/muscle-data';
import { figureOf, useApp } from '../state/store';
import { FIGURES, type Figure } from '../ui/body-figures';
import { space, useColors, type Theme } from '../ui/theme';
import { muscleName } from './exercise-text';

export const GLOW_COLOR = { low: 'glowLow', solid: 'glowSolid', high: 'glowHigh' } as const satisfies Record<Glow, keyof Theme>;
/** So hell flammt ein Muskel auf, bevor er seine Farbe annimmt. */
const SPARK = '#ffd9a0';
const START_MS = 350;
const STEP_MS = 330;
/** Auch ein Ganzkörpertraining leuchtet nicht länger als das. */
const ALL_MS = 2600;

const names = (ids: string[]) => MUSCLE_GROUPS.filter((g) => ids.includes(g.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map(muscleName);
/** Namen in der Reihenfolge der Kennungen */
export const glowNames = (ids: string[], most = ids.length) => names(ids.slice(0, most));

/** Vorder- und Rückseite. Mit `kindle` leuchten die Muskeln nacheinander auf, in der Reihenfolge von `levels`. */
export function GlowFigure({ levels, due = [], height, kindle }: { levels: Glows; due?: string[]; height: number; kindle?: boolean }) {
  const { front, back } = FIGURES[useApp(figureOf)];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: height > 200 ? space.l : space.xs }}>
      <Side figure={front} levels={levels} due={due} height={height} kindle={kindle} />
      <Side figure={back} levels={levels} due={due} height={height} kindle={kindle} />
    </View>
  );
}

function Side({ figure, levels, due, height, kindle }: { figure: Figure; levels: Glows; due: string[]; height: number; kindle?: boolean }) {
  const c = useColors();
  const size = { height, width: (height * figure.width) / figure.height };
  const viewBox = `0 0 ${figure.width} ${figure.height}`;
  const ids = Object.keys(levels);
  const step = Math.min(STEP_MS, ALL_MS / ids.length);
  return (
    <View style={size} accessibilityIgnoresInvertColors>
      <Svg viewBox={viewBox} {...size}>
        <Path d={figure.outline} fill={c.rested} />
        {!kindle && figure.muscles.map(({ muscle, d }, i) => levels[muscle] && <Path key={i} d={d} fill={c[GLOW_COLOR[levels[muscle]]]} />)}
      </Svg>
      {kindle && ids.map((id, i) => <Kindle key={id} figure={figure} muscle={id} color={c[GLOW_COLOR[levels[id]]]} size={size} delay={START_MS + i * step} />)}
      <Image key={figure.height} source={figure.shading} style={[StyleSheet.absoluteFill, size]} resizeMode="stretch" fadeDuration={0} />
      {due.length > 0 && (
        <Svg viewBox={viewBox} {...size} style={StyleSheet.absoluteFill}>
          {figure.muscles.map(({ muscle, d }, i) => due.includes(muscle) && (
            <Path key={i} d={d} fill="none" stroke={c.accentText} strokeWidth={(1.4 * figure.height) / height} strokeLinejoin="round" />
          ))}
        </Svg>
      )}
    </View>
  );
}

/** Ein Muskel: flammt hell auf und bleibt in seiner Farbe. */
function Kindle({ figure, muscle, color, size, delay }: { figure: Figure; muscle: string; color: string; size: { width: number; height: number }; delay: number }) {
  const glow = useSharedValue(0);
  const spark = useSharedValue(0);
  useEffect(() => {
    glow.value = withDelay(delay, withTiming(1, { duration: 260 }));
    spark.value = withDelay(delay, withSequence(withTiming(1, { duration: 160 }), withTiming(0, { duration: 620 })));
  }, [delay, glow, spark]);
  const glowing = useAnimatedStyle(() => ({ opacity: glow.value }));
  const sparking = useAnimatedStyle(() => ({ opacity: spark.value }));
  const paths = figure.muscles.filter((m) => m.muscle === muscle);
  if (!paths.length) return null;
  return [{ fill: color, style: glowing }, { fill: SPARK, style: sparking }].map(({ fill, style }) => (
    <Animated.View key={fill} style={[StyleSheet.absoluteFill, style]}>
      <Svg viewBox={`0 0 ${figure.width} ${figure.height}`} {...size}>
        {paths.map(({ d }, i) => <Path key={i} d={d} fill={fill} />)}
      </Svg>
    </Animated.View>
  ));
}
