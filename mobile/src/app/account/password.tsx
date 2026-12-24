import { router } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { passwordProblem } from '../../core/auth-problem';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { changePassword } from '../../state/account';
import { notice } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Text } from '../../ui/kit';
import { PasswordField } from '../../ui/TextField';

export default function Password() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  const fail = (message: TextKey) => {
    haptic.warning();
    setError(message);
    AccessibilityInfo.announceForAccessibility(t(message));
  };
  const save = async () => {
    if (busy) return;
    const problem = passwordProblem(next, again) ?? (next === current ? 'passwordSame' : null);
    if (problem) return fail(problem);
    setBusy(true);
    setError(null);
    const result = await changePassword(current, next);
    setBusy(false);
    if (!result.ok) return fail(result.message);
    haptic.success();
    router.back();
    notice(t('passwordChanged'));
  };

  return (
    <FormPage title={t('changePassword')} action={t('save')} busy={busy} disabled={!current || !next} onCancel={() => router.back()} onSave={() => void save()}>
      <PasswordField label={t('currentPassword')} value={current} onChangeText={setCurrent} autoFocus />
      <PasswordField fresh label={t('newPassword')} value={next} onChangeText={setNext} />
      <PasswordField fresh label={t('repeatPassword')} value={again} onChangeText={setAgain} />
      {error && <Text color="danger">{t(error)}</Text>}
    </FormPage>
  );
}
