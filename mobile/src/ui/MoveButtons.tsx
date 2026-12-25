import { View } from 'react-native';

import { t } from '../lib/i18n';
import { haptic } from '../lib/haptics';
import { Icon, Tap } from './kit';
import { radius, space, TOUCH, useColors } from './theme';

/** Danach liegt unter dem Daumen oft der Pfeil der Nachbarzeile. Ein schneller zweiter Tipp nähme den Zug zurück. */
const GUARD_MS = 400;
let last = { name: '', at: 0 };

/** Pfeile zum Verschieben. Am Rand der Liste bleiben sie stehen, damit nichts springt. */
export function MoveButtons({ name, index, count, filled, onMove }: {
  name: string; index: number; count: number; filled?: boolean; onMove: (by: -1 | 1) => void;
}) {
  const c = useColors();
  const button = (by: -1 | 1, disabled: boolean) => (
    <Tap
      disabled={disabled}
      onPress={() => {
        const at = Date.now();
        if (last.name !== name && at - last.at < GUARD_MS) {
          // Die Sperre hält, bis das Tippen aufhört.
          last.at = at;
          return;
        }
        last = { name, at };
        haptic.tap();
        onMove(by);
      }}
      accessibilityLabel={t(by < 0 ? 'moveUpNamed' : 'moveDownNamed', { name })}
      accessibilityState={{ disabled }}
      style={{ width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.field, borderCurve: 'continuous', backgroundColor: filled ? c.field : 'transparent' }}>
      <Icon name={by < 0 ? 'arrow.up' : 'arrow.down'} size={16} color={filled ? 'text' : 'muted'} />
    </Tap>
  );
  return (
    <View style={{ flexDirection: 'row', gap: filled ? space.s : 0 }}>
      {button(-1, index === 0)}
      {button(1, index === count - 1)}
    </View>
  );
}
