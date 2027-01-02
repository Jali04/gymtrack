import { StyleSheet, View } from 'react-native';

import { dayBefore, isQuick, logsOn, MEALS, mealOf, sumOf, type Meal } from '../core/nutrition';
import type { FoodLog } from '../core/types';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { syncSoon } from '../state/account';
import { addFoodLogs, fullLibrary, langOf, removeFoodLogs, restoreFoodLog, useApp } from '../state/store';
import { menu } from '../ui/dialogs';
import { Group, Icon, IconButton, Tap, Text } from '../ui/kit';
import { space, TOUCH } from '../ui/theme';
import { kcalText, MEAL_ICON, MEAL_NAME, openAdd, openAmount, openQuick, portionText } from './food';
import { GroupHeader } from './GroupHeader';
import type { ShowMessage } from './Toast';

/** Die vier Mahlzeiten eines Tages */
export function MealDay({ day, isToday, show }: { day: string; isToday: boolean; show: ShowMessage }) {
  const library = useApp(fullLibrary);
  const logs = logsOn(library, day);

  const copy = (meal: Meal, from: FoodLog[]) => {
    haptic.success();
    const ids = addFoodLogs(from.map((x) => x.entry), day, meal);
    syncSoon();
    show(ids.length === 1 ? t('addedOne') : t('addedMany', { n: ids.length }), {
      label: t('undo'),
      onPress: () => {
        removeFoodLogs(ids);
        syncSoon();
      },
    });
  };
  const remove = (x: FoodLog) => {
    removeFoodLogs([x.id]);
    syncSoon();
    show(t('foodRemoved', { name: x.entry.name }), {
      label: t('undo'),
      onPress: () => {
        restoreFoodLog(x);
        syncSoon();
      },
    });
  };

  const quick = logs.filter((x) => isQuick(x.entry));

  return (
    <View style={{ gap: space.s }}>
      <Group title={t('meals')}>
        {MEALS.map((meal, i) => {
          const list = logs.filter((x) => mealOf(x) === meal);
          const before = list.length ? [] : dayBefore(library, day, meal);
          const name = t(MEAL_NAME[meal]);
          return (
            <View key={meal}>
              <GroupHeader first={i === 0} icon={MEAL_ICON[meal]} title={name}>
                {list.length > 0 && <Text variant="label" color="muted" style={{ fontVariant: ['tabular-nums'] }}>{kcalText(sumOf(list).calories)}</Text>}
                <IconButton icon="plus" label={t('addTo', { meal: name })} color="accentText" onPress={() => openAdd({ day, meal })} />
              </GroupHeader>
              {list.map((x) => <LogRow key={x.id} log={x} slot={{ day, meal }} onRemove={() => remove(x)} />)}
              {before.length > 0 && (
                <Tap onPress={() => copy(meal, before)} style={styles.row} accessibilityLabel={`${t(isToday ? 'likeYesterday' : 'likeDayBefore')}, ${name}: ${before.map((x) => x.entry.name).join(', ')}, ${kcalText(sumOf(before).calories)}`}>
                  <Icon name="clock.arrow.circlepath" size={16} color="accentText" />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text color="accentText">{t(isToday ? 'likeYesterday' : 'likeDayBefore')}</Text>
                    <Text variant="small" color="muted" numberOfLines={1}>{before.map((x) => x.entry.name).join(', ')}</Text>
                  </View>
                  <Text variant="small" color="muted">{kcalText(sumOf(before).calories)}</Text>
                </Tap>
              )}
            </View>
          );
        })}
      </Group>
      {quick.length > 0 && <Text variant="small" color="muted" style={{ marginHorizontal: space.l }}>{t(quick.some((x) => !x.entry.protein) ? 'quickMissingAll' : 'quickMissing')}</Text>}
    </View>
  );
}

function LogRow({ log, slot, onRemove }: { log: FoodLog; slot: { day: string; meal: Meal }; onRemove: () => void }) {
  const lang = useApp(langOf);
  const { entry } = log;
  const edit = () => (isQuick(entry) ? openQuick : openAmount)(slot, { log: log.id });
  const options = () => menu(entry.name, [
    { label: t('edit'), onPress: edit },
    { label: t('deleteIt'), onPress: onRemove, danger: true },
  ]);
  const detail = portionText(entry, lang) || t('kcalOnly');
  return (
    <Tap
      onPress={edit}
      onLongPress={options}
      accessibilityLabel={[entry.name, detail, kcalText(entry.calories)].join(', ')}
      accessibilityActions={[{ name: 'delete', label: t('deleteIt') }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'delete' && onRemove()}
      style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text>{entry.name}</Text>
        <Text variant="small" color="muted">{detail}</Text>
      </View>
      <Text style={{ fontVariant: ['tabular-nums'] }}>{kcalText(entry.calories)}</Text>
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, paddingVertical: space.s },
});
