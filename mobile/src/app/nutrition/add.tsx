import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { foodsOf, isQuick, isUnclear, logsOn, mealAt, mealOf, recentOf, sumOf, type Meal } from '../../core/nutrition';
import type { FoodEntry } from '../../core/types';
import { foodText, kcalText, openAmount, openFood, openQuick, portionText } from '../../features/food';
import { MealPicker } from '../../features/MealPicker';
import { Toast, type Message } from '../../features/Toast';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { addFoodLogs, fullLibrary, langOf, nutritionReady, removeFoodLogs, useApp } from '../../state/store';
import { DoneButton } from '../../ui/CancelButton';
import { Group, IconButton, Row, Text } from '../../ui/kit';
import { SearchField } from '../../ui/SearchField';
import { space, useColors } from '../../ui/theme';

/** Mehr findet, wer sucht. So bleibt die Seite auch mit vielen eigenen Lebensmitteln flüssig. */
const SHOWN = 40;

export default function AddFood() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ day?: string; meal?: Meal }>();
  const [day] = useState(params.day ?? dayKey(Date.now()));
  const [meal, setMeal] = useState<Meal>(params.meal ?? mealAt(new Date().getHours()));
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<Message | null>(null);
  const hide = useCallback(() => setMessage(null), []);
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  if (!useApp(nutritionReady)) return null;

  const slot = { day, meal };
  const recent = recentOf(library, search);
  const foods = foodsOf(library, search);
  const eaten = logsOn(library, day).filter((x) => mealOf(x) === meal);
  const again = (entry: FoodEntry) => {
    haptic.success();
    const ids = addFoodLogs([entry], day, meal);
    syncSoon();
    setMessage({
      id: Date.now(), text: t('foodAdded', { name: entry.name }),
      action: {
        label: t('undo'),
        onPress: () => {
          removeFoodLogs(ids);
          syncSoon();
        },
      },
    });
  };

  const create = (
    <Group>
      <Row first icon="plus" title={search.trim() ? t('createFood', { name: search.trim() }) : t('newFood')} detail={t('newFoodHint')} onPress={() => openFood({ ...slot, name: search.trim() })} />
      <Row icon="flame.fill" title={t('kcalOnly')} detail={t('kcalOnlyHint')} onPress={() => openQuick(slot)} />
    </Group>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerRight: DoneButton }} />
      <View style={{ paddingHorizontal: space.l, gap: space.s }}>
        <MealPicker value={meal} onChange={setMeal} />
        <Text variant="small" color="muted" accessibilityLiveRegion="polite" style={{ marginLeft: space.l }}>
          {eaten.length ? t(eaten.length === 1 ? 'inMealOne' : 'inMeal', { n: eaten.length, kcal: kcalText(sumOf(eaten).calories) }) : t('inMealNone')}
        </Text>
      </View>
      <SearchField value={search} onChange={setSearch} label={t('searchFood')} />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ padding: space.l, paddingTop: 0, paddingBottom: insets.bottom + space.xl, gap: space.xl }}>
        {!search.trim() && create}
        {recent.length > 0 && (
          <Group title={t('recentFood')}>
            {recent.map(({ id, entry }, i) => (
              <View key={id} style={styles.recent}>
                <View style={{ flex: 1 }}>
                  <Row
                    first={i === 0}
                    title={entry.name}
                    detail={[portionText(entry, lang), kcalText(entry.calories)].filter(Boolean).join(' · ')}
                    right={<View />}
                    onPress={() => (isQuick(entry) ? openQuick : openAmount)(slot, { again: id })}
                  />
                </View>
                <IconButton icon="plus" label={t('addAgain', { name: entry.name, amount: portionText(entry, lang) || kcalText(entry.calories) })} color="accentText" onPress={() => again(entry)} />
              </View>
            ))}
          </Group>
        )}
        {foods.length > 0 && (
          <Group title={t('foods')}>
            {foods.slice(0, SHOWN).map((x, i) => (
              <Row key={x.id} first={i === 0} title={x.name} detail={foodText(x)} onPress={() => (isUnclear(x) ? openFood({ ...slot, id: x.id }) : openAmount(slot, { food: x.id }))} />
            ))}
            {foods.length > SHOWN && <Row title={t('moreFoods', { n: foods.length - SHOWN })} detail={t('moreFoodsHint')} />}
          </Group>
        )}
        {!recent.length && !foods.length && <Text color="muted" style={{ marginLeft: space.l }}>{t('noFoodMatch')}</Text>}
        {/* Wer sucht, will zuerst die Treffer sehen. */}
        {!!search.trim() && create}
      </ScrollView>
      <Toast message={message} onDone={hide} />
    </View>
  );
}

const styles = StyleSheet.create({
  recent: { flexDirection: 'row', alignItems: 'center', paddingRight: space.s },
});
