import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, TextInput, View } from 'react-native';

import { dayKey } from '../../core/ease';
import { numberText } from '../../core/format';
import { MAX_KCAL, mealAt, mealOf, parseValue, quickEntry, type Meal } from '../../core/nutrition';
import { parseAmount } from '../../core/supplements';
import { MealPicker } from '../../features/MealPicker';
import { announceAdded } from '../../features/food';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { addFoodLogs, fullLibrary, langOf, nutritionReady, removeFoodLogs, saveFoodLog, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Button, Group, Text } from '../../ui/kit';
import { NumberRow } from '../../ui/NumberRow';
import { radius, space, useColors } from '../../ui/theme';

/** Nur Kalorien, wenn sich das Gewicht nicht sagen lässt, etwa im Restaurant */
export default function QuickEntry() {
  const c = useColors();
  const params = useLocalSearchParams<{ day?: string; meal?: Meal; again?: string; log?: string }>();
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const ready = useApp(nutritionReady);
  const [log] = useState(() => library.nutrition_logs?.find((x) => x.id === (params.log ?? params.again)));
  const [meal, setMeal] = useState<Meal>(params.meal ?? (log ? mealOf(log) : mealAt(new Date().getHours())));
  const [before] = useState({ kcal: log ? numberText(log.entry.calories, lang, 0) : '', protein: log?.entry.protein ? numberText(log.entry.protein, lang, 1) : '' });
  const [kcal, setKcal] = useState(before.kcal);
  const [protein, setProtein] = useState(before.protein);
  const [name, setName] = useState(log?.entry.name ?? '');
  const [tried, setTried] = useState(false);
  const left = useRef(false);

  // Was nicht geändert wurde, gilt weiter, auch gerundet angezeigt oder über der Grenze.
  const calories = log && kcal === before.kcal ? log.entry.calories : parseAmount(kcal, lang, MAX_KCAL);
  const grams = log && protein === before.protein ? log.entry.protein : protein.trim() ? parseValue(protein, lang, 500) : 0;

  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  const leave = (action: () => void) => {
    if (left.current) return;
    haptic.success();
    action();
    syncSoon();
    back();
  };
  const save = () => {
    if (!calories || grams == null) {
      haptic.warning();
      setTried(true);
      return AccessibilityInfo.announceForAccessibility(t(calories ? 'proteinInvalid' : 'kcalInvalid'));
    }
    // Kohlenhydrate und Fett kann ein solcher Eintrag aus anderer Quelle trotzdem haben.
    const entry = { ...(log?.entry ?? quickEntry('', 0, 0)), name: name.trim() || t('quickName'), calories, protein: grams };
    leave(() => {
      if (params.log && log) saveFoodLog(log, { ...log, meal: meal === mealOf(log) ? log.meal : meal, entry });
      else {
        addFoodLogs([entry], params.day ?? dayKey(Date.now()), meal);
        announceAdded(entry.name);
      }
    });
  };

  return (
    <FormPage title={t(params.log ? 'editFoodLog' : 'kcalOnly')} action={t(params.log ? 'save' : 'addIt')} disabled={!ready || !kcal.trim()} onCancel={back} onSave={save}>
      <View style={{ gap: space.s }}>
        <Group>
          <NumberRow first title={t('calories')} unit="kcal" value={kcal} onChange={setKcal} autoFocus />
          <NumberRow title={t('protein')} unit="g" value={protein} onChange={setProtein} placeholder={t('optionalField')} />
        </Group>
        {tried && !calories && <Text variant="small" color="danger">{t('kcalInvalid')}</Text>}
        {tried && grams == null && <Text variant="small" color="danger">{t('proteinInvalid')}</Text>}
      </View>
      <TextInput
        defaultValue={name}
        onChangeText={setName}
        placeholder={t('quickNameHint')}
        placeholderTextColor={c.muted}
        accessibilityLabel={t('quickNameHint')}
        maxLength={80}
        maxFontSizeMultiplier={1.6}
        style={{ minHeight: 52, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17, backgroundColor: c.card, color: c.text }}
      />
      <MealPicker value={meal} onChange={setMeal} />
      {params.log && log && (
        <Button label={t('deleteEntry')} kind="danger" onPress={() => confirm(t('deleteNamed', { name: log.entry.name }), '', t('deleteIt'), () => leave(() => removeFoodLogs([log.id])), true)} />
      )}
    </FormPage>
  );
}
