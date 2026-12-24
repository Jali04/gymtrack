import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon, Text, type IconName } from '../ui/kit';
import { space, TOUCH, useColors } from '../ui/theme';

/** Zwischenüberschrift in einer Gruppe, etwa eine Tageszeit. Rechts ist Platz für einen Knopf. */
export function GroupHeader({ first, icon, title, children }: { first: boolean; icon: IconName; title: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.header, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Icon name={icon} size={16} color="muted" />
      <Text variant="label" color="muted" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.s, paddingLeft: space.l },
});
