import type { PropsWithChildren, ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './kit';
import { space } from './theme';

/** Tab-Seite mit großer Überschrift. */
export function Screen({ title, right, children }: PropsWithChildren<{ title: string; right?: ReactNode }>) {
  const insets = useSafeAreaInsets();
  return (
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
  );
}
