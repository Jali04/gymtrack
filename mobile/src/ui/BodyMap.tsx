import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Level } from '../core/progress';
import { BODY_BACK, BODY_BOX, BODY_FRONT } from './body-paths';
import { useColors, useIsLight } from './theme';

/** Von wenig nach viel */
const RAMP = {
  dark: { low: '#38441a', solid: '#5c7523', high: '#8fb62b', veryHigh: '#c8f135' },
  light: { low: '#cfe29a', solid: '#acc95f', high: '#8ab434', veryHigh: '#4e7d00' },
};

/** Farbe einer Stufe. Daneben steht immer auch das Wort. */
export function useLevelColor(): (level: Level) => string {
  const c = useColors();
  const ramp = RAMP[useIsLight() ? 'light' : 'dark'];
  return (level) => (level === 'none' ? c.field : ramp[level]);
}

/** Vorder- und Rückseite. Die Karte schmückt nur, die Zahlen stehen in der Liste. */
export function BodyMap({ levels, height = 220 }: { levels: Record<string, Level>; height?: number }) {
  const c = useColors();
  const color = useLevelColor();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'center', gap: 32 }}>
      {([[BODY_BOX.front, BODY_FRONT], [BODY_BOX.back, BODY_BACK]] as const).map(([box, regions]) => (
        <Svg key={box} viewBox={box} height={height} width={(height * 35) / 93}>
          {regions.map(({ muscle, d }, i) => (
            <Path key={i} d={d} fill={muscle ? color(levels[muscle] ?? 'none') : c.line} />
          ))}
        </Svg>
      ))}
    </View>
  );
}
