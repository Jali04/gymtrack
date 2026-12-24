import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, type TextInput } from 'react-native';

import { ResendMail } from '../features/ResendMail';
import { env } from '../lib/env';
import { t, type TextKey } from '../lib/i18n';
import { signIn } from '../state/account';
import { Button, Text } from '../ui/kit';
import { EmailField, PasswordField } from '../ui/TextField';
import { space } from '../ui/theme';

export default function SignInScreen() {
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  const submit = async () => {
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    const result = await signIn(email, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      AccessibilityInfo.announceForAccessibility(t(result.message));
    } else if (result.needsConsent) router.replace('/consent');
    else router.back();
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Text color="muted">{t('signInIntro')}</Text>
      <EmailField label={t('email')} value={email} onChangeText={setEmail} returnKeyType="next" onSubmitEditing={() => passwordInput.current?.focus()} />
      <PasswordField ref={passwordInput} label={t('password')} value={password} onChangeText={setPassword} returnKeyType="go" onSubmitEditing={() => void submit()} />
      {error && <Text color="danger">{t(error)}</Text>}
      {error === 'signInUnconfirmed' && <ResendMail email={email} />}
      <Button label={t('signIn')} busy={busy} disabled={!email.trim() || !password} onPress={() => void submit()} />
      <Button kind="secondary" label={t('createAccount')} onPress={() => router.replace({ pathname: '/account/register', params: { email } })} />
      {/* Den Link aus der Mail öffnet die Web-App. Zur Testdatenbank gibt es keine. */}
      {env.webUrl && <Button kind="plain" label={t('forgot')} onPress={() => router.push({ pathname: '/account/forgot', params: { email } })} />}
    </ScrollView>
  );
}
