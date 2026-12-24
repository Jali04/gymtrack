import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Linking, type TextInput } from 'react-native';

import { passwordProblem } from '../../core/auth-problem';
import { HEALTH_CONSENT_TEXT } from '../../core/consent';
import { legalUrls } from '../../lib/env';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { register } from '../../state/account';
import { ResendMail } from '../../features/ResendMail';
import { langOf, useApp } from '../../state/store';
import { Check } from '../../ui/Check';
import { FormPage } from '../../ui/FormPage';
import { Button, Text } from '../../ui/kit';
import { EmailField, PasswordField } from '../../ui/TextField';

/** Konto anlegen, mit derselben Einwilligung wie in der Web-App */
export default function Register() {
  const params = useLocalSearchParams<{ email?: string }>();
  const lang = useApp(langOf);
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [age, setAge] = useState(false);
  const [health, setHealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const againInput = useRef<ComponentRef<typeof TextInput>>(null);
  const typed = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setError(null);
  };

  const fail = (message: TextKey) => {
    haptic.warning();
    setError(message);
    AccessibilityInfo.announceForAccessibility(t(message));
  };
  const save = async () => {
    if (sent) return router.replace({ pathname: '/sign-in', params: { email } });
    if (busy) return;
    if (!/^\S+@\S+$/.test(email.trim())) return fail('emailInvalid');
    const problem = passwordProblem(password, again);
    if (problem) return fail(problem);
    if (!age || !health) return fail('consentNeeded');
    setBusy(true);
    setError(null);
    const result = await register(email, password);
    setBusy(false);
    if (!result.ok) return fail(result.message);
    haptic.success();
    if (!result.mail) return router.back();
    setSent(true);
    AccessibilityInfo.announceForAccessibility(t('confirmMail', { email: email.trim() }));
  };

  if (sent) {
    return (
      <FormPage title={t('createAccount')} action={t('toSignIn')} cancelLabel={t('close')} onCancel={() => router.back()} onSave={() => void save()}>
        <Text variant="headline">{t('confirmMailTitle')}</Text>
        <Text>{t('confirmMail', { email: email.trim() })}</Text>
        <Text color="muted">{t('confirmMailHint')}</Text>
        <ResendMail email={email} />
      </FormPage>
    );
  }
  return (
    <FormPage title={t('createAccount')} action={t('createAccount')} error={error && t(error)} lockable busy={busy} onCancel={() => router.back()} onSave={() => void save()}>
      <Text color="muted">{t('registerIntro')}</Text>
      <EmailField label={t('email')} value={email} onChangeText={typed(setEmail)} returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} />
      <PasswordField ref={passwordInput} fresh label={t('newPassword')} value={password} onChangeText={typed(setPassword)} returnKeyType="next" onSubmitEditing={() => againInput.current?.focus()} />
      <PasswordField ref={againInput} fresh label={t('repeatPassword')} value={again} onChangeText={typed(setAgain)} />
      <Check checked={age} onChange={typed(setAge)} text={t('consentAge')} />
      <Check checked={health} onChange={typed(setHealth)} text={HEALTH_CONSENT_TEXT[lang]} />
      <Button kind="plain" label={t('privacy')} onPress={() => void Linking.openURL(legalUrls(lang).privacy)} />
    </FormPage>
  );
}
