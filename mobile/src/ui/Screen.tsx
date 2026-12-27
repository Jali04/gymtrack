import { useIsFocused, useScrollToTop } from 'expo-router';
import { useRef, type ComponentRef, type PropsWithChildren, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HeaderTools } from './HeaderTools';
import { Text } from './kit';
import { space, useColors } from './theme';

/** Tab-Seite mit großer Überschrift, `right` steht daneben. `form`: Auf der Seite wird getippt. */
export function Screen({ title, right, form, children }: PropsWithChildren<{ title: string; right?: ReactNode; form?: boolean }>) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(list);
  const focused = useIsFocused();
  return (
    <>
      <ScrollView
        ref={list}
        scrollsToTop={focused}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps={form ? 'handled' : 'never'}
        keyboardDismissMode={form ? 'interactive' : 'none'}
        automaticallyAdjustKeyboardInsets={form}
        contentContainerStyle={{
          paddingTop: insets.top + space.l, paddingBottom: insets.bottom + 100, paddingHorizontal: space.l, gap: space.xl,
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="hero" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{title}</Text>
          <HeaderTools>{right}</HeaderTools>
        </View>
        {children}
      </ScrollView>
      {/* Sonst läuft der Text beim Scrollen durch die Uhrzeit. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: c.bg }} />
    </>
  );
}
