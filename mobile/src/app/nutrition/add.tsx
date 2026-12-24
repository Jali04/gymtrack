import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { againEntry, foodsOf, isQuick, isUnclear, logsOn, mealAt, mealOf, recentOf, sumOf, type Meal } from '../../core/nutrition';
import type { FoodEntry } from '../../core/types';
import { foodText, kcalText, openAmount, openFood, openQuick, portionText } from '../../features/food';
import { LoadingCard } from '../../features/LoadingCard';
import { MealPicker } from '../../features/MealPicker';
import { Toast, type Message } from '../../features/Toast';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { addFoodLogs, fullLibrary, getState, langOf, nutritionReady, removeFoodLogs, useApp } from '../../state/store';
import { DoneButton } from '../../ui/CancelButton';
import { dayTitle } from '../../ui/DayBar';
import { Group, IconButton, Row, Text } from '../../ui/kit';
import { SearchField } from '../../ui/SearchField';
import { space, useColors } from '../../ui/theme';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';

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
  const ready = useApp(nutritionReady);
  const keyboard = useKeyboardHeight();
  // Wer auf der Seite davor etwas eingetragen hat, beginnt mit einer neuen Suche.
  const [visits, setVisits] = useState(0);
  const seen = useRef(Infinity);
  useFocusEffect(useCallback(() => {
    const count = () => logsOn(fullLibrary(getState()), day).length;
    if (count() > seen.current) setSearch('');
    setVisits((n) => n + 1);
    return () => {
      seen.current = count();
    };
  }, [day]));
  // Beim Tippen auf „+“ bleibt die Reihenfolge stehen, sonst träfe der zweite Tipp etwas anderes.
  const recent = useMemo(() => {
    const now = fullLibrary(getState());
    return recentOf(now, search).map(({ id, entry }) => ({ id, entry: againEntry(now, entry) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, visits, ready]);

  const slot = { day, meal };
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

  if (!ready) return <View style={{ flex: 1, padding: space.l }}><LoadingCard /></View>;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerRight: DoneButton }} />
      <View style={{ paddingHorizontal: space.l, gap: space.s }}>
        <MealPicker value={meal} onChange={setMeal} />
        <Text variant="small" color="muted" accessibilityLiveRegion="polite" style={{ marginLeft: space.l }}>
          {day !== dayKey(Date.now()) && `${dayTitle(day, dayKey(Date.now()))}: `}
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
      <Toast message={message} onDone={hide} bottom={(keyboard || insets.bottom) + space.l} />
    </View>
  );
}

const styles = StyleSheet.create({
  recent: { flexDirection: 'row', alignItems: 'center', paddingRight: space.s },
});
