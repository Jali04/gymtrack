import { View } from 'react-native';

import { isDev } from '../lib/env';
import { Text } from './kit';
import { useColors } from './theme';

/** Macht die Testversion erkennbar, damit man sie nie mit der echten App verwechselt. */
export function DevBadge() {
  const c = useColors();
  if (!isDev) return null;
  return (
    <View style={{ borderWidth: 1.5, borderColor: c.warn, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text variant="label" color="warn">DEV</Text>
    </View>
  );
}
