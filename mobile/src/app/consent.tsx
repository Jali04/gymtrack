import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView } from 'react-native';

import { HEALTH_CONSENT_TEXT } from '../core/consent';
import { askSignOut } from '../features/sign-out';
import { legalUrls } from '../lib/env';
import { t } from '../lib/i18n';
import { giveConsent } from '../state/account';
import { langOf, useApp } from '../state/store';
import { Check } from '../ui/Check';
import { Button, Text } from '../ui/kit';
import { space } from '../ui/theme';

export default function ConsentScreen() {
  const lang = useApp(langOf);
  const [age, setAge] = useState(false);
  const [health, setHealth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const accept = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await giveConsent();
    setBusy(false);
    if (ok) router.back();
    else setFailed(true);
  };

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Text color="muted">{t('consentIntro')}</Text>
      <Check checked={age} onChange={setAge} text={t('consentAge')} />
      <Check checked={health} onChange={setHealth} text={HEALTH_CONSENT_TEXT[lang]} />
      <Button
        kind="plain"
        label={t('privacy')}
        onPress={() => void Linking.openURL(legalUrls(lang).privacy)}
      />
      {failed && <Text color="danger">{t('signInOffline')}</Text>}
      <Button label={t('consentAccept')} busy={busy} disabled={!age || !health} onPress={() => void accept()} />
      <Button kind="secondary" label={t('consentLater')} onPress={() => router.back()} />
      <Button kind="plain" label={t('consentDecline')} onPress={() => askSignOut(() => router.back())} />
      {/* Wie in der Web-App: Wer nicht einwilligt, kann das Konto auch gleich löschen. */}
      <Button kind="plain" label={t('deleteAccount')} onPress={() => router.push('/account/delete')} />
    </ScrollView>
  );
}
