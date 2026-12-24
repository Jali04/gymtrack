import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { env } from '../../lib/env';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { deleteAccount } from '../../state/account';
import { useApp } from '../../state/store';
import { confirm, notice } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Button, Text } from '../../ui/kit';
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
    <FormPage title={t('deleteAccount')} action={t('deleteForever')} error={error && t(error)} danger lockable busy={busy} disabled={!password} onCancel={() => router.back()} onSave={() => confirm(t('deleteAccountTitle'), email ?? '', t('deleteForever'), () => void remove(), true)}>
      <Text>{t('deleteAccountBody')}</Text>
      <Text color="muted">{t('deleteAccountHint')}</Text>
      <Button kind="secondary" label={t('saveBackup')} onPress={() => router.push('/data')} />
      <PasswordField label={t('confirmWithPassword')} value={password} onChangeText={(v) => {
        setPassword(v);
        setError(null);
      }} />
      {busy && <Text color="muted">{t('deleting')}</Text>}
      {env.webUrl && <Button kind="plain" label={t('forgot')} disabled={busy} onPress={() => router.push({ pathname: '/account/forgot', params: { email: email ?? '' } })} />}
    </FormPage>
  );
}
