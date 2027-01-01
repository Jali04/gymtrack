import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { averageGlow } from '../core/glow';
import type { MuscleWeek } from '../core/progress';
import { t } from '../lib/i18n';
import { figureOf, useApp } from '../state/store';
import { FIGURES } from '../ui/body-figures';
import { Text } from '../ui/kit';
import { space, useColors } from '../ui/theme';
import { GLOW_COLOR, GlowFigure } from './GlowFigure';
import { LEVEL_NAME, recentDate } from './progress';

const KEYS = [['none', 'rested'], ['low', GLOW_COLOR.low], ['solid', GLOW_COLOR.solid], ['high', GLOW_COLOR.high]] as const;

/** Überschrift zur Figur. Ohne zwei normale Wochen gibt es noch keinen Schnitt. */
export const periodName = ({ span }: MuscleWeek) => t(span ? 'yourAverage' : 'thisWeek');

/** Zeitraum, große Figur und Legende. Die Karte schmückt nur, die Zahlen stehen in der Liste. */
export function BodyMap({ muscles, height = 280 }: { muscles: MuscleWeek; height?: number }) {
  const c = useColors();
  const { front, back } = FIGURES[useApp(figureOf)];
  // Auf schmalen Geräten kleiner, damit beide Seiten in die Karte passen.
  const room = useWindowDimensions().width - 5 * space.l;
  const h = Math.min(height, room / (front.width / front.height + back.width / back.height));
  const { span, weeks } = muscles;
  return (
    <View style={{ gap: space.m }}>
      <Text variant="small" color="muted">
        {span ? t('musclesAverage', { n: weeks, from: recentDate(span.from), to: recentDate(span.to) }) : t('musclesThisWeek')}
      </Text>
      <View style={{ alignItems: 'center' }}><GlowFigure levels={averageGlow(muscles)} height={h} /></View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.legend}>
        {KEYS.map(([level, color]) => (
          <View key={level} style={styles.key}>
            <View style={[styles.dot, { backgroundColor: c[color] }]} />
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
  dot: { width: 12, height: 12, borderRadius: 3 },
});
