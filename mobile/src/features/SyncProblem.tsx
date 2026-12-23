import { router } from 'expo-router';

import { t } from '../lib/i18n';
import { useApp } from '../state/store';
import { Button, Card, Text } from '../ui/kit';

/** Was nur die Person lösen kann: neu anmelden oder einwilligen. Sonst nichts. */
export function SyncProblem() {
  const sync = useApp((s) => s.sync);
  if (sync === 'consent') {
    return (
      <Card>
        <Text variant="headline">{t('syncConsent')}</Text>
        <Button kind="secondary" label={t('consentTitle')} onPress={() => router.push('/consent')} />
      </Card>
    );
  }
  if (sync === 'expired') {
    return (
      <Card>
        <Text variant="headline">{t('sessionExpired')}</Text>
        <Button kind="secondary" label={t('signIn')} onPress={() => router.push('/sign-in')} />
      </Card>
    );
  }
  return null;
}
