import { router } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { View } from 'react-native';

import { t } from '../lib/i18n';
import { DevBadge } from './DevBadge';
import { IconButton } from './kit';

/** Rechts neben der Überschrift jedes Tabs: Knöpfe der Seite, ganz außen immer die Einstellungen. */
export function HeaderTools({ children }: PropsWithChildren) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <DevBadge />
      {children}
      <IconButton icon="gearshape.fill" label={t('tabSettings')} size={21} onPress={() => router.push('/settings')} />
    </View>
  );
}
