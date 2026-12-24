import type { PropsWithChildren, ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './kit';
import { space, useColors } from './theme';

/** Tab-Seite mit großer Überschrift. */
export function Screen({ title, right, children }: PropsWithChildren<{ title: string; right?: ReactNode }>) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          paddingTop: insets.top + space.l, paddingBottom: insets.bottom + 100, paddingHorizontal: space.l, gap: space.xl,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="hero" accessibilityRole="header">{title}</Text>
          {right}
        </View>
        {children}
      </ScrollView>
      {/* Sonst läuft der Text beim Scrollen durch die Uhrzeit. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: c.bg }} />
    </>
  );
}
