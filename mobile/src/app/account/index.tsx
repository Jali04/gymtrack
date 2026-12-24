import { router } from 'expo-router';
import { ScrollView } from 'react-native';

import { askSignOut } from '../../features/sign-out';
import { t } from '../../lib/i18n';
import { GUEST } from '../../state/storage';
import { useApp } from '../../state/store';
import { Group, Row, Text } from '../../ui/kit';
import { space } from '../../ui/theme';

export default function Account() {
  const email = useApp((s) => s.email);
  const guest = useApp((s) => s.scope === GUEST);
  // Kurz nach dem Abmelden, bis die Seite zu ist
  if (guest) return null;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl }}>
      {email && <Text color="muted" style={{ marginLeft: space.l }}>{t('signedInAs', { email })}</Text>}
      <Group>
        <Row first icon="key.fill" quiet title={t('changePassword')} onPress={() => router.push('/account/password')} />
        <Row icon="rectangle.portrait.and.arrow.right" quiet title={t('signOut')} onPress={() => askSignOut(() => router.dismissAll())} />
      </Group>
      <Group>
        <Row first icon="trash.fill" quiet danger title={t('deleteAccount')} detail={t('deleteAccountRow')} onPress={() => router.push('/account/delete')} />
      </Group>
    </ScrollView>
  );
}
