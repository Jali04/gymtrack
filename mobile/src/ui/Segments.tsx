import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { haptic } from '../lib/haptics';
import { Tap, Text } from './kit';
import { radius, TOUCH, useColors } from './theme';

/** Umschalter mit wenigen festen Möglichkeiten */
export function Segments<T extends string>({ options, value, onChange, label, hint, style }: {
  options: readonly (readonly [T, string])[]; value: T; onChange: (value: T) => void;
  label?: string; hint?: string; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <View accessibilityLabel={label} style={[styles.bar, { backgroundColor: c.field }, style]}>
      {options.map(([id, text]) => {
        const on = id === value;
        return (
          <Tap
            key={id}
            accessibilityHint={hint}
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              haptic.tap();
              onChange(id);
            }}
            style={[styles.part, on && { backgroundColor: c.accent }]}>
            <Text variant="label" color={on ? 'onAccent' : 'muted'} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{text}</Text>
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
