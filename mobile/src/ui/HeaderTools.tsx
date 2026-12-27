import { router } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { View } from 'react-native';

import { t } from '../lib/i18n';
import { DevBadge } from './DevBadge';
import { IconButton } from './kit';
import { TOUCH } from './theme';

/** Rechts neben der Überschrift jedes Tabs: Knöpfe der Seite. Auch ohne Knopf gleich hoch, damit die Überschrift beim Wischen nicht springt. */
export function HeaderTools({ children }: PropsWithChildren) {
  return (
    <View style={{ minHeight: TOUCH, flexDirection: 'row', alignItems: 'center' }}>
      <DevBadge />
      {children}
    </View>
  );
}

/** Nur auf dem Tab „Training“, ganz außen */
export const SettingsButton = () => (
  <IconButton icon="gearshape.fill" label={t('tabSettings')} size={21} onPress={() => router.push('/settings')} />
);
