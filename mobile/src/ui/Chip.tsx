import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { haptic } from '../lib/haptics';
import { Tap, Text } from './kit';
import { radius, space, TOUCH, useColors } from './theme';

export const Chips = ({ children }: { children: ReactNode }) => <View style={styles.chips}>{children}</View>;

/** `mark` steht vor dem Text, damit die Auswahl nicht nur an der Farbe hängt. */
export function Chip({ label, spoken, on, mark, onPress }: {
  label: string; spoken?: string; on: boolean; mark?: string; onPress: () => void;
}) {
  const c = useColors();
  const half = mark === '½';
  return (
    <Tap
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityLabel={spoken ?? label}
      accessibilityState={{ selected: on }}
      style={[styles.chip, { backgroundColor: on ? (half ? c.accentSoft : c.accent) : c.field }]}>
      <Text variant="label" color={on && !half ? 'onAccent' : 'text'}>{mark && on ? `${mark} ${label}` : label}</Text>
    </Tap>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chip: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.m, borderRadius: radius.field, borderCurve: 'continuous' },
});
