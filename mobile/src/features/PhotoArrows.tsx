import { View } from 'react-native';

import { t } from '../lib/i18n';
import { Icon, Tap } from '../ui/kit';
import { space, TOUCH } from '../ui/theme';

const box = { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' } as const;

/** Blättern: links geht es zurück in der Zeit. Am Ende wird der Pfeil blass und bleibt an seinem Platz. */
export function PhotoArrows({ at, count, onGo, name }: { at: number; count: number; onGo: (at: number) => void; name?: string }) {
  const label = (text: string) => (name ? `${name}: ${text}` : text);
  return (
    <View style={{ flexDirection: 'row', gap: space.s }}>
      <Tap disabled={at >= count - 1} onPress={() => onGo(at + 1)} accessibilityLabel={label(t('olderPhoto'))} style={box}><Icon name="chevron.left" size={20} /></Tap>
      <Tap disabled={at <= 0} onPress={() => onGo(at - 1)} accessibilityLabel={label(t('newerPhoto'))} style={box}><Icon name="chevron.right" size={20} /></Tap>
    </View>
  );
}
