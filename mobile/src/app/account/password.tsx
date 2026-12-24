import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, type TextInput } from 'react-native';

import { passwordProblem } from '../../core/auth-problem';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { changePassword } from '../../state/account';
import { notice } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { PasswordField } from '../../ui/TextField';

export default function Password() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  const nextInput = useRef<ComponentRef<typeof TextInput>>(null);
  const againInput = useRef<ComponentRef<typeof TextInput>>(null);
  const typed = (set: (v: string) => void) => (v: string) => {
    set(v);
    setError(null);
  };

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
    <FormPage title={t('changePassword')} action={t('save')} error={error && t(error)} lockable busy={busy} disabled={!current || !next} onCancel={() => router.back()} onSave={() => void save()}>
      <PasswordField label={t('currentPassword')} value={current} onChangeText={typed(setCurrent)} autoFocus returnKeyType="next" onSubmitEditing={() => nextInput.current?.focus()} />
      <PasswordField ref={nextInput} fresh label={t('newPassword')} value={next} onChangeText={typed(setNext)} returnKeyType="next" onSubmitEditing={() => againInput.current?.focus()} />
      <PasswordField ref={againInput} fresh label={t('repeatPassword')} value={again} onChangeText={typed(setAgain)} />
    </FormPage>
  );
}
