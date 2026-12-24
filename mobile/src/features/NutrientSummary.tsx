import { StyleSheet, View } from 'react-native';

import { MACROS } from '../core/nutrition';
import { numberText } from '../core/format';
import type { Nutrients } from '../core/types';
import { t } from '../lib/i18n';
import { langOf, useApp } from '../state/store';
import { Card, Text } from '../ui/kit';
import { space } from '../ui/theme';
import { kcalText, NUTRIENT_NAME, whole } from './food';

/** Kalorien groß, darunter Eiweiß, Kohlenhydrate und Fett */
export function NutrientSummary({ values }: { values: Nutrients | null }) {
  const lang = useApp(langOf);
  const macros = MACROS.map((key) => [t(NUTRIENT_NAME[key]), values ? `${numberText(values[key], lang, 1)} g` : '–'] as const);
  return (
    <Card>
      <View
        accessible={!!values}
        accessibilityElementsHidden={!values}
        importantForAccessibility={values ? 'auto' : 'no-hide-descendants'}
        accessibilityLabel={values ? [kcalText(values.calories), ...macros.map((m) => m.join(': '))].join(', ') : undefined}
        style={{ gap: space.m }}>
        <Text variant="hero" style={styles.kcal}>{values ? whole(values.calories) : '–'} <Text color="muted">kcal</Text></Text>
        <View style={{ flexDirection: 'row' }}>
          {macros.map(([name, value]) => (
            <View key={name} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
              <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>{value}</Text>
              <Text variant="small" color="muted" numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
            </View>
          ))}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  kcal: { textAlign: 'center', fontVariant: ['tabular-nums'] },
});
