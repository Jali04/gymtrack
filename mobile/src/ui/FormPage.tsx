import { Stack } from 'expo-router';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../lib/i18n';
import { Button, Tap, Text } from './kit';
import { space, TOUCH, useColors } from './theme';
import { useKeyboardHeight } from './useKeyboardHeight';

/** Formular mit Abbrechen oben und dem Speichern-Knopf über der Tastatur */
export function FormPage({ title, action, disabled, busy, danger, onCancel, onSave, page, children }: {
  title: string; action: string; disabled?: boolean; busy?: boolean; danger?: boolean; onCancel: () => void; onSave: () => void; page?: Ref<ComponentRef<typeof ScrollView>>; children: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title, headerLeft: () => <Tap onPress={onCancel} style={styles.cancel}><Text color="accentText">{t('cancel')}</Text></Tap> }} />
      <ScrollView ref={page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: space.l, gap: space.xl }}>
        {children}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        <Button label={action} kind={danger ? 'danger' : 'primary'} disabled={disabled} busy={busy} onPress={onSave} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
