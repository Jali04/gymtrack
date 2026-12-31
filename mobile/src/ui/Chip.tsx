import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { haptic } from '../lib/haptics';
import { Icon, Tap, Text, type IconName } from './kit';
import { radius, space, TOUCH, useColors } from './theme';

export const Chips = ({ children }: { children: ReactNode }) => <View style={styles.chips}>{children}</View>;

/** `mark` steht vor dem Text, damit die Auswahl nicht nur an der Farbe hängt. Mit `icon` wird das Symbol zum Haken. */
export function Chip({ label, spoken, hint, on, mark, icon, disabled, onPress }: {
  label: string; spoken?: string; hint?: string; on: boolean; mark?: string; icon?: IconName; disabled?: boolean; onPress: () => void;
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
      accessibilityHint={hint}
      accessibilityState={{ selected: on, disabled: !!disabled }}
      style={[styles.chip, { opacity: disabled ? 0.4 : 1, backgroundColor: on ? (half ? c.accentSoft : c.accent) : c.field }]}>
      {icon && <Icon name={on ? 'checkmark' : icon} size={16} color={on && !half ? 'onAccent' : 'muted'} />}
      <Text variant="label" color={on && !half ? 'onAccent' : 'text'}>{mark && on ? `${mark} ${label}` : label}</Text>
    </Tap>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chip: { minHeight: TOUCH, minWidth: TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s, paddingHorizontal: space.m, borderRadius: radius.field, borderCurve: 'continuous' },
});
