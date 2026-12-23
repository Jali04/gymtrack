import { useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';

import { Text } from './kit';
import { space, useColors } from './theme';

export interface ChartPoint {
  time: number;
  value: number;
  /** Blass und nicht Teil der Linie */
  pale?: boolean;
}

const DOT = 4;
const PAD = { top: 14, bottom: 10, side: 10 };

const lineOf = (spots: { x: number; y: number }[]) => spots.map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');

/** Lage der Punkte. Die Achse beginnt nicht bei null, sonst wäre Fortschritt kaum zu sehen. */
function layout(points: ChartPoint[], width: number, height: number, pad: typeof PAD) {
  const values = points.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  // Kleine Schwankungen sollen nicht wie große Sprünge aussehen.
  const span = Math.max(high - low, high * 0.1) || 1;
  const middle = (low + high) / 2;
  const [first, last] = [points[0].time, points[points.length - 1].time];
  return points.map((p) => ({
    ...p,
    x: last === first ? width / 2 : pad.side + ((p.time - first) / (last - first)) * (width - 2 * pad.side),
    y: pad.top + (0.5 - (p.value - middle) / span) * (height - pad.top - pad.bottom),
  }));
}

/** Kurve zum Antippen und Entlangfahren. Die Zahl zum gewählten Punkt zeigt die Seite darüber. */
export function LineChart({ points, selected, onSelect, height = 180, label, from, to }: {
  points: ChartPoint[]; selected: number | null; onSelect: (index: number) => void; height?: number; label: string; from: string; to: string;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const spots = width ? layout(points, width, height, PAD) : [];
  const line = spots.filter((p) => !p.pale);
  const pick = (e: GestureResponderEvent) => {
    const { locationX } = e.nativeEvent;
    if (!spots.length) return;
    onSelect(spots.reduce((near, p, i) => (Math.abs(p.x - locationX) < Math.abs(spots[near].x - locationX) ? i : near), 0));
  };
  const chosen = selected == null ? undefined : spots[selected];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={pick}
        onResponderMove={pick}
        // Wer nach oben oder unten wischt, will die Seite bewegen.
        onResponderTerminationRequest={() => true}
        style={{ height }}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {width > 0 && (
            <Svg width={width} height={height}>
              <Defs>
                <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={c.accentText} stopOpacity={0.28} />
                  <Stop offset="1" stopColor={c.accentText} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke={c.line} />
              {line.length > 1 && (
                <>
                  <Path d={`${lineOf(line)}L${line[line.length - 1].x},${height}L${line[0].x},${height}Z`} fill="url(#area)" />
                  <Path d={lineOf(line)} stroke={c.accentText} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" fill="none" />
                </>
              )}
              {chosen && <Line x1={chosen.x} x2={chosen.x} y1={0} y2={height} stroke={c.muted} strokeDasharray="3 4" />}
              {spots.map((p, i) => {
                const on = i === selected;
                // Bei vielen Trainings reicht die Linie, einzelne Punkte würden ineinanderlaufen.
                if (!on && !p.pale && points.length > 30) return null;
                return (
                  <Circle
                    key={i} cx={p.x} cy={p.y} r={on ? DOT + 2 : DOT}
                    fill={p.pale ? c.card : c.accentText} stroke={p.pale ? c.muted : c.card} strokeWidth={2}
                  />
                );
              })}
            </Svg>
          )}
        </View>
      </View>
      <View style={styles.dates}>
        <Text variant="small" color="muted">{from}</Text>
        <Text variant="small" color="muted">{to}</Text>
      </View>
    </View>
  );
}

const SPARK = { top: 4, bottom: 4, side: 4 };

/** Kleine Kurve in einer Zeile, nur zum Hinsehen */
export function Spark({ points, width = 64, height = 28 }: { points: ChartPoint[]; width?: number; height?: number }) {
  const c = useColors();
  const full = points.filter((p) => !p.pale);
  if (full.length < 2) return null;
  const spots = layout(full, width, height, SPARK);
  const last = spots[spots.length - 1];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Path d={lineOf(spots)} stroke={c.accentText} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
        <Circle cx={last.x} cy={last.y} r={3} fill={c.accentText} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  dates: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: space.xs },
});
