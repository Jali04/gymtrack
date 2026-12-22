import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, ScrollView, TextInput } from 'react-native';

import { env } from '../lib/env';
import { t, type TextKey } from '../lib/i18n';
import { signIn } from '../state/account';
import { Button, Text } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

export default function SignInScreen() {
  const c = useColors();
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TextKey | null>(null);

  const submit = async () => {
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    const result = await signIn(email, password);
    setBusy(false);
    if (!result.ok) setError(result.message);
    else if (result.needsConsent) router.replace('/consent');
    else router.back();
  };

  const field = {
    height: 52, borderRadius: radius.field, borderCurve: 'continuous' as const, paddingHorizontal: space.l,
    fontSize: 17, backgroundColor: c.field, color: c.text,
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Text color="muted">{t('signInIntro')}</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder={t('email')}
        accessibilityLabel={t('email')}
        placeholderTextColor={c.muted}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="username"
        autoComplete="email"
        returnKeyType="next"
        onSubmitEditing={() => passwordInput.current?.focus()}
        style={field}
      />
      <TextInput
        ref={passwordInput}
        value={password}
        onChangeText={setPassword}
        placeholder={t('password')}
        accessibilityLabel={t('password')}
        placeholderTextColor={c.muted}
        secureTextEntry
        textContentType="password"
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        style={field}
      />
      {error && <Text color="danger" accessibilityLiveRegion="polite">{t(error)}</Text>}
      <Button label={t('signIn')} busy={busy} disabled={!email.trim() || !password} onPress={() => void submit()} />
      {/* Konto anlegen und Passwort zurücksetzen laufen vorerst über die Web-App. */}
      {env.webUrl && (
        <>
          <Button kind="plain" label={t('createAccount')} onPress={() => void Linking.openURL(env.webUrl!)} />
          <Button kind="plain" label={t('forgot')} onPress={() => void Linking.openURL(env.webUrl!)} />
        </>
      )}
    </ScrollView>
  );
}
