import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { deleteAccount } from '../../state/account';
import { useApp } from '../../state/store';
import { confirm, notice } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Text } from '../../ui/kit';
import { PasswordField } from '../../ui/TextField';

/** Die einzige Löschfunktion für das Konto: Passwort eingeben, dann noch einmal bestätigen. */
export default function DeleteAccount() {
  const email = useApp((s) => s.email);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await deleteAccount(password);
    setBusy(false);
    if (!result.ok) {
      haptic.warning();
      setError(result.message);
      return AccessibilityInfo.announceForAccessibility(t(result.message));
    }
    router.dismissAll();
    notice(t('accountDeleted'), t('accountDeletedBody'));
  };

  return (
    <FormPage title={t('deleteAccount')} action={t('deleteForever')} danger busy={busy} disabled={!password} onCancel={() => router.back()} onSave={() => confirm(t('deleteAccountTitle'), email ?? '', t('deleteForever'), () => void remove(), true)}>
      <Text>{t('deleteAccountBody')}</Text>
      <Text color="muted">{t('deleteAccountHint')}</Text>
      <PasswordField label={t('confirmWithPassword')} value={password} onChangeText={(v) => {
        setPassword(v);
        setError(null);
      }} />
      {error && <Text color="danger">{t(error)}</Text>}
    </FormPage>
  );
}
