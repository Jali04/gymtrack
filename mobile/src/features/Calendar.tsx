import { AccessibilityInfo, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { absencesOf, dayKey, dayTime, lastDay } from '../core/ease';
import { swipeStep } from '../core/tabs';
import type { Library } from '../core/types';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { Card, Icon, IconButton, Tap, Text } from '../ui/kit';
import { usePagerGesture } from '../ui/TabPager';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { ABSENCE_ICON, ABSENCE_NAME, rangeText } from './absence';
import { shortDay } from './history';

export interface Shown {
  /** wie 2026-12 */
  month: string;
  /** Gewählter Tag wie 2026-12-23, sonst der ganze Monat */
  day: string | null;
}

/** Etwas weniger als ein Siebtel: Aufgerundet passten auf manchen iPhones nur sechs Tage in eine Zeile. */
const CELL = '14.28%';

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  return dayKey(new Date(y, m - 1 + by, 1, 12).getTime()).slice(0, 7);
};

/** Tage des Monats, davor leere Felder bis zum ersten Wochentag (ab Montag) */
function cells(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number);
  const before = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  return [...Array.from({ length: before }, () => null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
}

/** Trainingstage eines Monats. Ein Tag filtert die Liste darunter, nochmal antippen zeigt wieder alle. */
export function Calendar({ library, shown, onChange, trained }: { library: Library; shown: Shown; onChange: (shown: Shown) => void; trained: Set<string> }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const today = dayKey(Date.now());
  const title = (month: string) => new Date(dayTime(`${month}-01`)).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  const move = (by: number) => {
    const month = shiftMonth(shown.month, by);
    AccessibilityInfo.announceForAccessibility(title(month));
    onChange({ month, day: null });
  };
  const breaks = absencesOf(library).filter((a) => a.from.slice(0, 7) <= shown.month && lastDay(a).slice(0, 7) >= shown.month);
  const latest = shown.month >= today.slice(0, 7);
  // Hier blättert Wischen den Monat um, nicht den Tab.
  const pager = usePagerGesture();
  const pan = usePanGesture({
    runOnJS: true,
    block: pager,
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    onDeactivate: (e) => {
      const by = e.canceled ? 0 : swipeStep(e.translationX, e.velocityX, width);
      if (!by || (by > 0 && latest)) return;
      haptic.tap();
      move(by);
    },
  });
  return (
    <GestureDetector gesture={pan}>
      <View collapsable={false}>
        <Card style={{ padding: space.m, gap: space.s }}>
          <View style={styles.head}>
            <IconButton icon="chevron.left" label={t('previousMonth')} onPress={() => move(-1)} />
            <Text variant="headline">
              {title(shown.month)}
            </Text>
            {latest ? <View style={{ width: TOUCH }} /> : <IconButton icon="chevron.right" label={t('nextMonth')} onPress={() => move(1)} />}
          </View>
          <View style={styles.grid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: 7 }, (_, i) => (
              <Text key={i} variant="label" color="muted" maxFontSizeMultiplier={1.2} style={{ width: CELL, textAlign: 'center' }}>{shortDay(i)}</Text>
            ))}
          </View>
          <View style={styles.grid}>
            {cells(shown.month).map((day, i) => {
              if (!day) return <View key={`leer-${i}`} style={styles.cell} />;
              const done = trained.has(day);
              const on = shown.day === day;
              const away = breaks.find((a) => a.from <= day && day <= (a.to || a.mode === 'deload' ? lastDay(a) : today));
              const number = (
                <>
                <View style={[styles.day, done && { backgroundColor: c.accent }, on && { borderWidth: 3, borderColor: c.text }, day === today && !done && { borderWidth: 1, borderColor: c.muted }]}>
                  <Text variant="small" color={done ? 'onAccent' : 'muted'} maxFontSizeMultiplier={1.2} style={[done && { fontWeight: '700' }, day === today && { textDecorationLine: 'underline' }]}>{Number(day.slice(8))}</Text>
                </View>
                {away && <View style={[styles.away, { backgroundColor: c.warn }]} />}
                </>
              );
              if (!done && !on) {
                return <View key={day} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.cell}>{number}</View>;
              }
              return (
                <Tap
                  key={day}
                  accessibilityLabel={`${new Date(dayTime(day)).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}${done ? `, ${t('trainedOn')}` : ''}${away ? `, ${t(ABSENCE_NAME[away.mode])}` : ''}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    haptic.tap();
                    onChange({ ...shown, day: on ? null : day });
                  }}
                  style={styles.cell}>
                  {number}
                </Tap>
              );
            })}
          </View>
          {breaks.map((a) => (
            <View key={a.id} accessible style={styles.legend}>
              <View style={[styles.mark, { backgroundColor: c.warn }]} />
              <Icon name={ABSENCE_ICON[a.mode]} size={14} color="muted" />
              <Text variant="small" color="muted" style={{ flex: 1 }}>{`${t(ABSENCE_NAME[a.mode])}: ${rangeText(a)}`}</Text>
            </View>
          ))}
        </Card>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: CELL, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  away: { position: 'absolute', bottom: 0, width: 14, height: 3, borderRadius: 1.5 },
  mark: { width: 14, height: 3, borderRadius: 1.5 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.s },
  day: { width: 36, height: 36, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});
