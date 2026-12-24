import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { sendPasswordMail } from '../../state/account';
import { FormPage } from '../../ui/FormPage';
import { Text } from '../../ui/kit';
import { EmailField } from '../../ui/TextField';

/** Passwort vergessen: Der Link kommt per E-Mail und öffnet die Webseite. */
export default function Forgot() {
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TextKey | null>(null);
  const sent = message === 'resetSent';

  const save = async () => {
    if (sent) return router.back();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const result = await sendPasswordMail(email);
    setBusy(false);
    const next = result.ok ? 'resetSent' : result.message;
    if (result.ok) haptic.success();
    else haptic.warning();
    setMessage(next);
    AccessibilityInfo.announceForAccessibility(t(next));
  };

  return (
    <FormPage title={t('forgot')} action={t(sent ? 'finish' : 'sendLink')} lockable busy={busy} disabled={!email.trim()} onCancel={() => router.back()} onSave={() => void save()}>
      <Text color="muted">{t('resetIntro')}</Text>
      <EmailField label={t('email')} value={email} onChangeText={(v) => {
        setEmail(v);
        setMessage(null);
      }} autoFocus={!email} />
      {message && <Text color={sent ? 'text' : 'danger'}>{t(message)}</Text>}
    </FormPage>
  );
}
