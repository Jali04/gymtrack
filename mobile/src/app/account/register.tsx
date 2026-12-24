import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo, Linking } from 'react-native';

import { passwordProblem } from '../../core/auth-problem';
import { HEALTH_CONSENT_TEXT } from '../../core/consent';
import { legalUrls } from '../../lib/env';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { register } from '../../state/account';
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
      <FormPage title={t('createAccount')} action={t('toSignIn')} onCancel={() => router.back()} onSave={() => void save()}>
        <Text variant="headline">{t('confirmMailTitle')}</Text>
        <Text>{t('confirmMail', { email: email.trim() })}</Text>
        <Text color="muted">{t('confirmMailHint')}</Text>
      </FormPage>
    );
  }
  return (
    <FormPage title={t('createAccount')} action={t('createAccount')} busy={busy} onCancel={() => router.back()} onSave={() => void save()}>
      <Text color="muted">{t('registerIntro')}</Text>
      <EmailField label={t('email')} value={email} onChangeText={setEmail} />
      <PasswordField fresh label={t('newPassword')} value={password} onChangeText={setPassword} />
      <PasswordField fresh label={t('repeatPassword')} value={again} onChangeText={setAgain} />
      <Check checked={age} onChange={setAge} text={t('consentAge')} />
      <Check checked={health} onChange={setHealth} text={HEALTH_CONSENT_TEXT[lang]} />
      {error && <Text color="danger">{t(error)}</Text>}
      <Button kind="plain" label={t('privacy')} onPress={() => void Linking.openURL(legalUrls(lang).privacy)} />
    </FormPage>
  );
}
