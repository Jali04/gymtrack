import { StyleSheet, View } from 'react-native';

import { t } from '../lib/i18n';
import { Tap, Text } from './kit';
import { radius, space, TOUCH, useColors } from './theme';

/** Zahl mit Minus und Plus daneben. */
export function Stepper({ label, spoken = label, value, onStep }: { label: string; spoken?: string; value: string; onStep: (direction: -1 | 1) => void }) {
  const c = useColors();
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={spoken}
      accessibilityValue={{ text: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment') onStep(1);
        if (e.nativeEvent.actionName === 'decrement') onStep(-1);
      }}
      // Ein Doppeltipp träfe sonst die Mitte der Zeile, also das Minus.
      onAccessibilityTap={() => {}}
      style={styles.stepper}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, minWidth: 0 }}>{label}</Text>
      <Tap onPress={() => onStep(-1)} accessibilityLabel={t('less', { what: spoken })} style={[styles.step, { backgroundColor: c.field }]}>
        <Text variant="title">−</Text>
      </Tap>
      <Text variant="title" maxFontSizeMultiplier={1.3} style={styles.value}>{value}</Text>
      <Tap onPress={() => onStep(1)} accessibilityLabel={t('moreOf', { what: spoken })} style={[styles.step, { backgroundColor: c.field }]}>
        <Text variant="title">+</Text>
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 52 },
  step: { width: TOUCH, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 64, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
