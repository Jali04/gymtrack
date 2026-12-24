import { AccessibilityInfo, View } from 'react-native';

import type { Photo } from '../core/photos';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { Icon, Tap } from '../ui/kit';
import { space, TOUCH } from '../ui/theme';
import { photoDate } from './photo';

const box = { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' } as const;

/** Das wievielte Foto es ist, vom ersten an gezählt */
export const photoCount = (at: number, count: number) => t('photoCount', { i: count - at, n: count });

/** Blättern: links geht es zurück in der Zeit. Am Ende wird der Pfeil blass und bleibt an seinem Platz. */
export function PhotoArrows({ photos, at, onGo, name }: { photos: Photo[]; at: number; onGo: (at: number) => void; name?: string }) {
  const label = (text: string) => (name ? `${name}: ${text}` : text);
  const go = (to: number) => {
    haptic.tap();
    onGo(to);
    AccessibilityInfo.announceForAccessibility(label(`${photoDate(photos[to].date)}, ${photoCount(to, photos.length)}`));
  };
  return (
    <View style={{ flexDirection: 'row', gap: space.s }}>
      <Tap disabled={at >= photos.length - 1} onPress={() => go(at + 1)} accessibilityLabel={label(t('olderPhoto'))} style={box}><Icon name="chevron.left" size={20} /></Tap>
      <Tap disabled={at <= 0} onPress={() => go(at - 1)} accessibilityLabel={label(t('newerPhoto'))} style={box}><Icon name="chevron.right" size={20} /></Tap>
    </View>
  );
}
