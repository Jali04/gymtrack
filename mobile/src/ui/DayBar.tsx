import { StyleSheet, View } from 'react-native';

import { dayKey, dayTime, shiftDay } from '../core/ease';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { Icon, Tap, Text, type IconName } from './kit';
import { radius, space, TOUCH, useColors } from './theme';

export function dayTitle(day: string, today: string): string {
  if (day === today) return t('today');
  if (day === shiftDay(today, -1)) return t('yesterday');
  return new Date(dayTime(day)).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'long' });
}

/** Tag davor, Tag danach. In die Zukunft geht es nicht. */
export function DayBar({ day, now, onChange }: { day: string; now: Date; onChange: (day: string) => void }) {
  const c = useColors();
  const today = dayKey(now.getTime());
  const step = (icon: IconName, label: string, to: string) => (
    <Tap
      onPress={() => {
        haptic.tap();
        onChange(to);
      }}
      disabled={to > today}
      accessibilityLabel={label}
      accessibilityState={{ disabled: to > today }}
      style={[styles.step, { backgroundColor: c.field }]}>
      <Icon name={icon} size={16} />
    </Tap>
  );
  return (
    <View style={styles.bar}>
      {step('chevron.left', t('previousDay'), shiftDay(day, -1))}
      <View style={styles.middle}>
        <Text variant="headline" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>{dayTitle(day, today)}</Text>
        {day !== today && (
          <Tap onPress={() => onChange(today)} hitSlop={{ top: space.s, bottom: space.m, left: space.l, right: space.l }}>
            <Text variant="label" color="accentText">{t('backToToday')}</Text>
          </Tap>
        )}
      </View>
      {step('chevron.right', t('nextDay'), shiftDay(day, 1))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  // Fest, damit die Seite beim Blättern nicht springt.
  middle: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  step: { width: TOUCH, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});
