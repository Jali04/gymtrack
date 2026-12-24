import { Stack } from 'expo-router';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../lib/i18n';
import { Button, Tap, Text } from './kit';
import { space, TOUCH, useColors } from './theme';
import { useKeyboardHeight } from './useKeyboardHeight';

/** Formular mit Abbrechen oben und dem Speichern-Knopf über der Tastatur. `error` steht direkt darüber, dort sieht man es immer. `fixed`: scrollt nicht selbst, für ein großes Textfeld. */
export function FormPage({ title, action, disabled, busy, danger, lockable, error, cancelLabel, onCancel, onSave, page, fixed, children }: {
  title: string; action: string; disabled?: boolean; busy?: boolean; danger?: boolean; lockable?: boolean; error?: string | null; cancelLabel?: string; onCancel: () => void; onSave: () => void; page?: Ref<ComponentRef<typeof ScrollView>>; fixed?: boolean; children: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{
        title,
        // Was schon beim Server ist, lässt sich nicht mehr abbrechen. Nur `lockable`: Andere Formulare lassen sich nie wegwischen.
        ...(lockable && { gestureEnabled: !busy }),
        headerLeft: () => <Tap onPress={onCancel} disabled={busy} style={[styles.cancel, busy && { opacity: 0.4 }]}><Text color="accentText">{cancelLabel ?? t('cancel')}</Text></Tap>,
      }} />
      {fixed ? <View style={{ flex: 1, padding: space.l }}>{children}</View> : <ScrollView ref={page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: space.l, gap: space.xl }}>
        {children}
      </ScrollView>}
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        {!!error && <Text color="danger">{error}</Text>}
        <Button label={action} kind={danger ? 'danger' : 'primary'} disabled={disabled} busy={busy} onPress={onSave} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  footer: { padding: space.l, gap: space.m, borderTopWidth: StyleSheet.hairlineWidth },
});
