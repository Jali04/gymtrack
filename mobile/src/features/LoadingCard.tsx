import { ActivityIndicator } from 'react-native';

import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { useApp } from '../state/store';
import { Button, Card, Text } from '../ui/kit';
import { SyncProblem } from './SyncProblem';

/** Bis die Daten des Kontos da sind */
export function LoadingCard() {
  const sync = useApp((s) => s.sync);
  if (sync === 'syncing') {
    return (
      <Card style={{ alignItems: 'center' }}>
        <ActivityIndicator />
        <Text color="muted">{t('loadingAccount')}</Text>
      </Card>
    );
  }
  if (sync === 'consent' || sync === 'expired') return <SyncProblem />;
  return (
    <Card>
      <Text variant="headline">{t('loadingFailed')}</Text>
      <Button label={t('retry')} onPress={() => void syncNow()} />
    </Card>
  );
}
