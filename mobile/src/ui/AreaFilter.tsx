import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Area } from '../core/exercises';
import { haptic } from '../lib/haptics';
import { t, type TextKey } from '../lib/i18n';
import { Tap, Text } from './kit';
import { radius, space, TOUCH, useColors } from './theme';

const AREAS: [Area, TextKey][] = [['all', 'areaAll'], ['gym', 'areaGym'], ['mobility', 'areaMobility']];

/** Alle · Kraft · Mobility */
export function AreaFilter({ value, onChange, style }: { value: Area; onChange: (area: Area) => void; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View accessibilityLabel={t('areaFilter')} style={[styles.bar, { backgroundColor: c.field }, style]}>
      {AREAS.map(([area, label]) => {
        const on = area === value;
        return (
          <Tap
            key={area}
            accessibilityHint={t('areaFilter')}
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              haptic.tap();
              onChange(area);
            }}
            style={[styles.part, on && { backgroundColor: c.accent }]}>
            <Text variant="label" color={on ? 'onAccent' : 'muted'} numberOfLines={1}>{t(label)}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderRadius: radius.field, borderCurve: 'continuous' },
  part: { flex: 1, minHeight: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});
