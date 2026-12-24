import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { againEntry, foodsOf, isQuick, isUnclear, logsOn, mealAt, mealOf, recentOf, sumOf, type Meal } from '../../core/nutrition';
import { FoodSearchError, searchOnline, type FoundFood } from '../../core/open-food';
import type { FoodEntry } from '../../core/types';
import { foodText, kcalText, openAmount, openFood, openFound, openQuick, openScan, portionText } from '../../features/food';
import { FoodSourceNote } from '../../features/FoodSourceNote';
import { LoadingCard } from '../../features/LoadingCard';
import { MealPicker } from '../../features/MealPicker';
import { Toast, type Message } from '../../features/Toast';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { openFood as source } from '../../lib/open-food';
import { syncSoon } from '../../state/account';
import { addFoodLogs, fullLibrary, getState, langOf, nutritionReady, products, removeFoodLogs, useApp } from '../../state/store';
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
  const [online, setOnline] = useState<FoundFood[] | 'loading' | 'busy' | 'failed' | null>(null);
  const request = useRef<AbortController | null>(null);
  // Treffer gehören zu dem Wort, nach dem gesucht wurde.
  useEffect(() => {
    setOnline(null);
    return () => request.current?.abort();
  }, [search]);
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

  // Wer weitergeht, soll dort nicht „5 Treffer“ hören.
  useFocusEffect(useCallback(() => () => {
    request.current?.abort();
    setOnline((now) => (now === 'loading' ? null : now));
  }, []));

  const searchWeb = async () => {
    if (online === 'loading') return;
    Keyboard.dismiss();
    request.current?.abort();
    const stop = new AbortController();
    request.current = stop;
    setOnline('loading');
    const found = await searchOnline(source, search, lang, stop.signal).catch((e) => (e instanceof FoodSearchError ? e.reason : 'failed'));
    if (stop.signal.aborted) return;
    setOnline(found);
    AccessibilityInfo.announceForAccessibility(typeof found === 'string' ? t(found === 'busy' ? 'onlineBusy' : 'onlineFailed') : found.length ? t('onlineCount', { n: found.length }) : t('onlineNone'));
  };

  const scan = <Row first={!search.trim()} icon="barcode.viewfinder" title={t('scanBarcode')} detail={t('scanBarcodeHint')} onPress={() => openScan(slot)} />;
  const create = (
    <Group>
      {!search.trim() && scan}
      <Row first={!!search.trim()} icon="plus" title={search.trim() ? t('createFood', { name: search.trim() }) : t('newFood')} detail={t('newFoodHint')} onPress={() => openFood({ ...slot, name: search.trim() })} />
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
        {!!search.trim() && (
          <Group>
            <Row first icon="magnifyingglass" title={t('searchOnline')} detail={t('searchOnlineHint')} onPress={() => void searchWeb()} right={online === 'loading' ? <ActivityIndicator /> : undefined} />
            {scan}
          </Group>
        )}
        {(online === 'busy' || online === 'failed') && <Text color="muted" style={{ marginLeft: space.l }}>{t(online === 'busy' ? 'onlineBusy' : 'onlineFailed')}</Text>}
        {Array.isArray(online) && (
          <View style={{ gap: space.s }}>
            {online.length ? (
              <Group title={t('foundOnline')}>
                {online.map((x, i) => <Row key={i} first={i === 0} title={x.name} detail={t('per100', { kcal: kcalText(x.per.calories!) })} onPress={() => openFound(library, products(), slot, x)} />)}
              </Group>
            ) : <Text color="muted" style={{ marginLeft: space.l }}>{t('onlineNone')}</Text>}
            <View style={{ marginLeft: space.l }}><FoodSourceNote text="onlineSource" /></View>
          </View>
        )}
        {!!search.trim() && create}
      </ScrollView>
      <Toast message={message} onDone={hide} bottom={(keyboard || insets.bottom) + space.l} />
    </View>
  );
}

const styles = StyleSheet.create({
  recent: { flexDirection: 'row', alignItems: 'center', paddingRight: space.s },
});
