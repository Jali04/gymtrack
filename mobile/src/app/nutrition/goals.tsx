import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { LOWEST_KCAL, minKcal } from '../../core/calorie-goal';
import { goalsOf, macroKcal, NUTRIENTS, parseValue } from '../../core/nutrition';
import type { GoalValues } from '../../core/types';
import { kcalText, NUTRIENT_NAME } from '../../features/food';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { fullLibrary, langOf, nutritionReady, saveNutritionGoals, useApp } from '../../state/store';
import { storage } from '../../state/storage';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Group, Row, Text } from '../../ui/kit';
import { NumberRow } from '../../ui/NumberRow';
import { space } from '../../ui/theme';

const MAX = { calories: 10_000, protein: 1000, carbs: 2000, fat: 1000 };

export default function Goals() {
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const ready = useApp(nutritionReady);
  const scope = useApp((s) => s.scope);
  const [before] = useState(() => {
    const goals = goalsOf(library);
    const value = (n?: number) => (n == null ? '' : String(Math.round(n)));
    return { calories: value(goals?.calories), protein: value(goals?.protein), carbs: value(goals?.carbs), fat: value(goals?.fat) };
  });
  const [form, setForm] = useState(before);
  const [error, setError] = useState<TextKey | null>(null);
  const left = useRef(false);
  const changed = JSON.stringify(form) !== JSON.stringify(before);

  const parsed = Object.fromEntries(NUTRIENTS.map((k) => {
    const n = parseValue(form[k], lang, MAX[k]);
    return [k, n == null ? null : Math.round(n)];
  })) as Record<keyof GoalValues, number | null>;
  const complete = NUTRIENTS.every((k) => parsed[k] != null);
  const goals = complete ? (parsed as GoalValues) : null;
  const sum = goals && macroKcal(goals);
  const off = goals && sum && Math.abs(sum - goals.calories) > 0.1 * goals.calories;

  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  const cancel = () => {
    if (changed) confirm(t('discardChanges'), '', t('intervalDiscard'), back, true, t('keepEditing'));
    else back();
  };
  const fail = (message: TextKey) => {
    haptic.warning();
    setError(message);
    AccessibilityInfo.announceForAccessibility(t(message));
  };
  const save = () => {
    if (!goals) return fail('goalsMissing');
    if (goals.calories < LOWEST_KCAL) return fail('goalTooLow');
    const write = () => {
      haptic.success();
      saveNutritionGoals(goals);
      syncSoon();
      back();
    };
    // Wer seine Angaben im Rechner gemacht hat, bekommt die passende Grenze.
    if (goals.calories < minKcal(storage.body(scope).sex ?? 'female')) confirm(t('goalLowTitle'), t('goalLowBody'), t('saveAnyway'), write);
    else write();
  };

  return (
    <FormPage title={t('goals')} action={t('save')} disabled={!ready} onCancel={cancel} onSave={save}>
      <Text color="muted">{t('goalsBody')}</Text>
      <Group>
        <Row first icon="lightbulb.fill" title={t('calculateGoals')} detail={t('calculateGoalsHint')} onPress={() => router.replace('/nutrition/calculator')} />
      </Group>
      <View style={{ gap: space.s }}>
        <Group title={t('perDay')}>
          {NUTRIENTS.map((k, i) => (
            <NumberRow
              key={k}
              first={i === 0}
              title={t(NUTRIENT_NAME[k])}
              unit={k === 'calories' ? 'kcal' : 'g'}
              value={form[k]}
              onChange={(v) => {
                setError(null);
                setForm((f) => ({ ...f, [k]: v }));
              }}
              placeholder="0"
            />
          ))}
        </Group>
        {error && <Text variant="small" color="danger">{t(error)}</Text>}
        {!!off && <Text variant="small" color="muted">{t('macroSum', { kcal: kcalText(sum) })}</Text>}
      </View>
    </FormPage>
  );
}
