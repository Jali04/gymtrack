import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Level } from '../core/progress';
import { LEVEL_NAME } from './progress';
import { t } from '../lib/i18n';
import { BODY_BACK, BODY_BOX, BODY_FRONT } from '../ui/body-paths';
import { Text } from '../ui/kit';
import { ramps, space, useColors, useIsLight } from '../ui/theme';

const LEVELS: Level[] = ['none', 'low', 'solid', 'high', 'veryHigh'];

function useLevelColor(): (level: Level) => string {
  const c = useColors();
  const ramp = ramps[useIsLight() ? 'light' : 'dark'];
  return (level) => (level === 'none' ? c.field : ramp[level]);
}

/** Vorder- und Rückseite mit Legende. Die Karte schmückt nur, die Zahlen stehen in der Liste. */
export function BodyMap({ levels, height = 220 }: { levels: Record<string, Level>; height?: number }) {
  const c = useColors();
  const color = useLevelColor();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: space.m }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 32 }}>
        {([[BODY_BOX.front, BODY_FRONT], [BODY_BOX.back, BODY_BACK]] as const).map(([box, regions]) => (
          <Svg key={box} viewBox={box} height={height} width={(height * 35) / 93}>
            {regions.map(({ muscle, d }, i) => (
              <Path key={i} d={d} fill={muscle ? color(levels[muscle] ?? 'none') : c.line} />
            ))}
          </Svg>
        ))}
      </View>
      <View style={styles.legend}>
        {LEVELS.map((level) => (
          <View key={level} style={styles.key}>
            <View style={[styles.dot, { backgroundColor: color(level), borderColor: c.muted }]} />
            <Text variant="small" color="muted">{t(LEVEL_NAME[level])}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.m, rowGap: space.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  dot: { width: 12, height: 12, borderRadius: 3, borderWidth: StyleSheet.hairlineWidth },
});
