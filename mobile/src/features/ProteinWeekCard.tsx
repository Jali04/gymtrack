import { StyleSheet, View } from 'react-native';

import { dayTime, shiftDay } from '../core/ease';
import { proteinWeek, type ProteinDay } from '../core/nutrition';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { chosenGoals, fullLibrary, updatePrefs, useApp } from '../state/store';
import { menu } from '../ui/dialogs';
import { Card, IconButton, Tap, Text } from '../ui/kit';
import { Column } from '../ui/motion';
import { radius, space, useColors } from '../ui/theme';
import { whole } from './food';
import type { ShowMessage } from './Toast';

const BAR_AREA = 60;

const dateText = (day: string, format: Intl.DateTimeFormatOptions) => new Date(dayTime(day)).toLocaleDateString(locale(), format);

/** Sieben Tage Eiweiß. Ein Tag ohne Eintrag bleibt einfach leer, und ein Tipp öffnet den Tag. */
export function ProteinWeekCard({ day, today, onPick, show }: { day: string; today: string; onPick: (day: string) => void; show: ShowMessage }) {
  const c = useColors();
  const library = useApp(fullLibrary);
  const goal = useApp(chosenGoals)?.protein ?? 0;
  const { days, average } = proteinWeek(library, day, today);
  if (!days.some((x) => x.logged)) return null;
  const highest = Math.max(goal, 1, ...days.map((x) => x.grams));
  const height = (grams: number) => (grams / highest) * BAR_AREA;

  const hide = () => {
    updatePrefs({ proteinWeek: false });
    show(t('proteinWeekHidden'), { label: t('undo'), onPress: () => updatePrefs({ proteinWeek: true }) });
  };
  // Weiter zurück sagt der Wochentag allein nicht, welcher Tag es ist.
  const name = (key: string) => (key === today ? t('today') : dateText(key, key > shiftDay(today, -7) ? { weekday: 'long' } : { weekday: 'long', day: 'numeric', month: 'long' }));
  const spoken = (x: ProteinDay) =>
    `${name(x.day)}: ${!x.logged ? t('noFoodLogged') : x.atLeast ? t('atLeastGrams', { n: whole(x.grams) }) : `${whole(x.grams)} g`}`;

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline" accessibilityRole="header">{t('proteinWeek')}</Text>
          <Text variant="small" color="muted">{average ? t('proteinAverage', { g: whole(average.grams), n: average.counted }) : t('proteinAverageLater')}</Text>
        </View>
        <View style={styles.menu}>
          <IconButton icon="ellipsis" label={`${t('proteinWeek')}: ${t('more')}`} onPress={() => menu(t('proteinWeek'), [{ label: t('hideIt'), onPress: hide }])} />
        </View>
      </View>
      <View>
        <View style={{ flexDirection: 'row' }}>
          {days.map((x) => {
            const on = x.day === day;
            return (
              <Tap
                key={x.day}
                onPress={() => {
                  haptic.tap();
                  onPick(x.day);
                }}
                accessibilityLabel={spoken(x)}
                accessibilityState={{ selected: on }}
                style={styles.day}>
                <View style={{ height: BAR_AREA, justifyContent: 'flex-end', alignSelf: 'stretch' }}>
                  {x.logged && (
                    <Column
                      height={Math.max(3, height(x.grams))}
                      style={[styles.bar, x.atLeast ? { borderWidth: on ? 2.5 : 1.5, borderColor: c.blue } : { backgroundColor: c.blue, opacity: on ? 1 : 0.65 }]}
                    />
                  )}
                </View>
                <Text variant="label" color={on ? 'text' : 'muted'} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{dateText(x.day, { weekday: 'short' })}</Text>
                <Text variant="label" color={on ? 'text' : 'muted'} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={{ fontVariant: ['tabular-nums'] }}>
                  {x.logged ? `${whole(x.grams)}${x.atLeast ? '+' : ''}` : ' '}
                </Text>
              </Tap>
            );
          })}
        </View>
        {goal > 0 && <View pointerEvents="none" style={[styles.goal, { top: BAR_AREA - height(goal), backgroundColor: c.muted }]} />}
      </View>
      {goal > 0 && <Text variant="small" color="muted">{t('proteinLine', { n: whole(goal) })}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  // Ohne Lücken dazwischen ist jede Säule breit genug zum Antippen.
  day: { flex: 1, alignItems: 'center', gap: space.xs, paddingHorizontal: 3 },
  bar: { alignSelf: 'stretch', borderRadius: radius.field / 2, borderCurve: 'continuous' },
  goal: { position: 'absolute', left: 0, right: 0, height: 1 },
  menu: { marginTop: -space.m, marginRight: -space.m },
});
