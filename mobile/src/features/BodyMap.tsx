import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Level } from '../core/progress';
import { t } from '../lib/i18n';
import { figureOf, useApp } from '../state/store';
import { FIGURES, type Figure } from '../ui/body-figures';
import { Text } from '../ui/kit';
import { muscleRamp, space, useColors } from '../ui/theme';
import { LEVEL_NAME } from './progress';

const LEVELS: Level[] = ['none', 'low', 'solid', 'high', 'veryHigh'];

/** Vorder- und Rückseite mit Legende. Die Karte schmückt nur, die Zahlen stehen in der Liste. */
export function BodyMap({ levels, height = 280 }: { levels: Record<string, Level>; height?: number }) {
  const c = useColors();
  const { front, back } = FIGURES[useApp(figureOf)];
  // Auf schmalen Geräten kleiner, damit beide Seiten in die Karte passen.
  const room = useWindowDimensions().width - 4 * space.l - space.xl;
  const h = Math.min(height, room / (front.width / front.height + back.width / back.height));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: space.m }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.xl }}>
        <Side figure={front} levels={levels} height={h} />
        <Side figure={back} levels={levels} height={h} />
      </View>
      <View style={styles.legend}>
        {LEVELS.map((level) => (
          <View key={level} style={styles.key}>
            <View style={[styles.dot, { backgroundColor: muscleRamp[level], borderColor: c.muted }]} />
            <Text variant="small" color="muted">{t(LEVEL_NAME[level])}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Unten die Farbflächen, darüber die Schatten der Figur. */
function Side({ figure, levels, height }: { figure: Figure; levels: Record<string, Level>; height: number }) {
  const size = { height, width: (height * figure.width) / figure.height };
  return (
    <View style={size} accessibilityIgnoresInvertColors>
      <Svg viewBox={`0 0 ${figure.width} ${figure.height}`} {...size}>
        <Path d={figure.outline} fill={muscleRamp.none} />
        {figure.muscles.map(({ muscle, d }, i) => {
          const level = levels[muscle] ?? 'none';
          return level === 'none' ? null : <Path key={i} d={d} fill={muscleRamp[level]} />;
        })}
      </Svg>
      <Image key={figure.height} source={figure.shading} style={[StyleSheet.absoluteFill, size]} resizeMode="stretch" fadeDuration={0} />
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.m, rowGap: space.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  dot: { width: 12, height: 12, borderRadius: 3, borderWidth: StyleSheet.hairlineWidth },
});
