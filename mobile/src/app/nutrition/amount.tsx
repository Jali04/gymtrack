import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, TextInput, View } from 'react-native';

import { dayKey } from '../../core/ease';
import { numberText } from '../../core/format';
import { foodsNamed, isUnclear, MAX_GRAMS, mealAt, mealOf, pieceWeight, portion, type Meal } from '../../core/nutrition';
import { parseAmount } from '../../core/supplements';
import type { FoodLog, Nutrients } from '../../core/types';
import { announceAdded, foodText, kcalText, openFood } from '../../features/food';
import { MealPicker } from '../../features/MealPicker';
import { NutrientSummary } from '../../features/NutrientSummary';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { addFoodLogs, fullLibrary, langOf, nutritionReady, removeFoodLogs, saveFoodLog, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Button, Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';

/** Menge zu einem Lebensmittel: neu (`food`), noch einmal (`again`) oder an einem Eintrag (`log`). */
export default function Amount() {
  const c = useColors();
  const params = useLocalSearchParams<{ day?: string; meal?: Meal; food?: string; again?: string; log?: string }>();
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const ready = useApp(nutritionReady);
  const [log] = useState((): FoodLog | undefined => library.nutrition_logs?.find((x) => x.id === (params.log ?? params.again)));
  const [meal, setMeal] = useState<Meal>(params.meal ?? (log ? mealOf(log) : mealAt(new Date().getHours())));
  const [text, setText] = useState(log ? numberText(log.entry.grams, lang, 1) : '');
  const [tried, setTried] = useState(false);
  const left = useRef(false);

  // Auf die Portion gerundete Werte werden ungenau, wenn man sie hochrechnet. Beim Ändern gilt trotzdem, was eingetragen war.
  // Bei zwei Lebensmitteln mit demselben Namen ist offen, welches es war.
  const named = params.again && log ? foodsNamed(library, log.entry.name) : [];
  // Verschwindet es, während die Seite offen ist, gelten die Werte vom Öffnen.
  const [opened] = useState(() => library.food_library?.find((x) => x.id === params.food));
  const food = library.food_library?.find((x) => x.id === params.food) ?? opened ?? (named.length === 1 && !isUnclear(named[0]) ? named[0] : undefined);
  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  if (!food && !log) return <FormPage title={t('howMuch')} action={t('addIt')} disabled onCancel={back} onSave={back}><Text color="muted">{t('foodGone')}</Text></FormPage>;
  const name = food?.name ?? log!.entry.name;
  const from: Nutrients & { grams: number } = food ? { ...food.per, grams: 100 } : log!.entry;
  const same = !!log && text === numberText(log.entry.grams, lang, 1);
  const grams = same ? log.entry.grams : parseAmount(text, lang, MAX_GRAMS);
  const entry = grams == null ? null : same && !food ? log.entry : portion(name, from, grams);
  const piece = pieceWeight(name);

  const leave = (action: () => void) => {
    if (left.current) return;
    haptic.success();
    action();
    syncSoon();
    back();
  };
  const save = () => {
    if (!entry) {
      haptic.warning();
      setTried(true);
      return AccessibilityInfo.announceForAccessibility(t('gramsInvalid'));
    }
    leave(() => {
      if (params.log && log) saveFoodLog(log, { ...log, meal: meal === mealOf(log) ? log.meal : meal, entry });
      else {
        addFoodLogs([entry], params.day ?? dayKey(Date.now()), meal);
        announceAdded(name);
      }
    });
  };
  const addPiece = () => {
    const sum = Math.min(MAX_GRAMS, (grams ?? 0) + piece!);
    setText(numberText(sum, lang, 1));
    AccessibilityInfo.announceForAccessibility(`${numberText(sum, lang, 1)} g, ${kcalText(portion(name, from, sum).calories)}`);
  };

  return (
    <FormPage title={t(params.log ? 'editFoodLog' : 'howMuch')} action={t(params.log ? 'save' : 'addIt')} disabled={!ready || !text.trim()} onCancel={back} onSave={save}>
      <View style={{ gap: space.xs }}>
        <Text variant="title" accessibilityRole="header">{name || t('quickName')}</Text>
        {food && <Text color="muted">{foodText(food)}</Text>}
      </View>
      <View style={{ gap: space.m }}>
        <View style={[styles.field, { backgroundColor: c.card }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="0"
            placeholderTextColor={c.muted}
            accessibilityLabel={t('gramsSpoken')}
            keyboardType="decimal-pad"
            autoFocus
            selectTextOnFocus
            maxLength={7}
            maxFontSizeMultiplier={1}
            style={[styles.number, { color: c.text }]}
          />
          <Text variant="title" color="muted">g</Text>
        </View>
        {tried && !entry && <Text variant="small" color="danger">{t('gramsInvalid')}</Text>}
        {piece && <Chips><Chip label={t('onePiece', { g: piece })} icon="plus" on={false} onPress={addPiece} /></Chips>}
        <Text variant="small" color="muted">{t('gramsHint')}</Text>
      </View>
      <NutrientSummary values={entry} />
      <MealPicker value={meal} onChange={setMeal} />
      {params.food && food && <Button label={t('editFood')} kind="plain" onPress={() => openFood({ id: food.id })} />}
      {params.log && log && (
        <Button label={t('deleteEntry')} kind="danger" onPress={() => confirm(t('deleteNamed', { name: name || t('quickName') }), '', t('deleteIt'), () => leave(() => removeFoodLogs([log.id])), true)} />
      )}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: space.s, borderRadius: radius.card, borderCurve: 'continuous', padding: space.l },
  number: { fontSize: 48, fontWeight: '800', width: 180, textAlign: 'right', fontVariant: ['tabular-nums'], padding: 0 },
});
