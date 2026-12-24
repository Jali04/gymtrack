import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, TextInput, View } from 'react-native';

import { fold } from '../../core/exercises';
import { numberText } from '../../core/format';
import { foodProblem, isUnclear, NUTRIENTS, parseValue, per100, type Meal } from '../../core/nutrition';
import { parseAmount } from '../../core/supplements';
import type { Food, Nutrients } from '../../core/types';
import { uid } from '../../core/workout';
import { NUTRIENT_NAME } from '../../features/food';
import { FoodSourceNote } from '../../features/FoodSourceNote';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { deleteItem, fullLibrary, langOf, nutritionReady, rememberProduct, saveFood, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Button, Card, Group, Text } from '../../ui/kit';
import { NumberRow } from '../../ui/NumberRow';
import { Segments } from '../../ui/Segments';
import { radius, space, useColors } from '../../ui/theme';

/** Lebensmittel anlegen oder ändern. Mit Tag und Mahlzeit geht es danach zur Menge. */
export default function EditFood() {
  const c = useColors();
  const { id, name: suggested, day, meal, found, code, ...online } = useLocalSearchParams<{ id?: string; name?: string; day?: string; meal?: Meal; found?: string; code?: string } & Partial<Record<keyof Nutrients, string>>>();
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const ready = useApp(nutritionReady);
  const [old] = useState(() => library.food_library?.find((x) => x.id === id));
  const [before] = useState(() => {
    const value = (n?: number) => (n == null ? '' : numberText(n, lang, 2));
    return { name: old?.name ?? (found ? '' : suggested) ?? '', calories: value(old?.per.calories), protein: value(old?.per.protein), carbs: value(old?.per.carbs), fat: value(old?.per.fat), basis: '', piece: '' };
  });
  const [start] = useState(() => {
    if (!found) return before;
    const value = (k: keyof Nutrients) => (online[k] && Number(online[k]) >= 0 ? numberText(Number(online[k]), lang, 1) : '');
    return { ...before, name: suggested ?? '', calories: value('calories'), protein: value('protein'), carbs: value('carbs'), fat: value('fat') };
  });
  const [form, setForm] = useState(start);
  const [error, setError] = useState<TextKey | null>(null);
  const left = useRef(false);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const edit = (patch: Partial<typeof form>) => {
    setError(null);
    setForm((f) => ({ ...f, ...patch }));
  };
  const changed = JSON.stringify(form) !== JSON.stringify(start);
  const unclear = !!old && isUnclear(old);

  const leave = (action: () => void) => {
    if (left.current) return;
    left.current = true;
    action();
  };
  const cancel = () => {
    const back = () => leave(() => router.back());
    if (changed) confirm(t('discardChanges'), '', t('intervalDiscard'), back, true, t('keepEditing'));
    else back();
  };
  const fail = (message: TextKey) => {
    haptic.warning();
    setError(message);
    page.current?.scrollTo({ y: 0 });
    AccessibilityInfo.announceForAccessibility(t(message));
  };
  const save = () => {
    if (!form.name.trim()) return fail('nameMissing');
    if (unclear && !form.basis) return fail('pickBasis');
    const typed = Object.fromEntries(NUTRIENTS.map((k) => [k, form[k] === before[k] && old ? old.per[k] : parseValue(form[k], lang, 10_000)]));
    if (NUTRIENTS.some((k) => typed[k] == null)) return fail('valuesMissing');
    const piece = form.basis === 'piece' ? parseAmount(form.piece, lang, 5000) : null;
    if (form.basis === 'piece' && !piece) return fail('pieceMissing');
    const values = piece ? per100(typed as unknown as Nutrients, piece) : (typed as unknown as Nutrients);
    const problem = foodProblem(values);
    if (problem === 'kcalTooHigh' || problem === 'tooMuch') return fail(problem);
    const write = () => leave(() => {
      haptic.success();
      const next: Food = { ...old, id: old?.id ?? uid(), custom: old?.custom ?? true, name: form.name.trim(), per: { ...values, size: 100 } };
      saveFood(old ?? null, next);
      if (code) rememberProduct(code, next.id);
      syncSoon();
      if (day && meal) router.replace({ pathname: '/nutrition/amount', params: { day, meal, food: next.id } });
      else router.back();
    });
    const twin = form.name === before.name && old ? undefined : library.food_library?.find((x) => x.id !== id && fold(x.name) === fold(form.name));
    const checkName = () => (twin ? confirm(t('nameTaken', { name: twin.name }), '', t('saveAnyway'), write) : write());
    if (problem === 'mismatch' && (changed || unclear || !!found)) confirm(t('mismatchTitle'), t('mismatchBody'), t('saveAnyway'), checkName);
    else checkName();
  };
  const remove = () => confirm(t('deleteFoodTitle', { name: old?.name ?? '' }), t('deleteFoodBody'), t('deleteIt'), () => leave(() => {
    haptic.success();
    deleteItem('food_library', id!);
    syncSoon();
    // Dahinter liegt die Seite mit der Menge zu diesem Lebensmittel.
    router.dismiss(2);
  }), true);

  return (
    <FormPage page={page} title={t(old ? 'editFood' : 'newFood')} action={t(day ? 'saveAndContinue' : 'save')} disabled={!ready} onCancel={cancel} onSave={save}>
      {error && <Text color="danger">{t(error)}</Text>}
      {!!found && (
        <View>
          <Text>{t(NUTRIENTS.some((k) => !form[k]) ? 'foundIncomplete' : 'foundCheck')}</Text>
          <FoodSourceNote text="onlineSource" />
        </View>
      )}
      <TextInput
        defaultValue={form.name}
        onChangeText={(name) => edit({ name })}
        placeholder={t('foodName')}
        placeholderTextColor={c.muted}
        accessibilityLabel={t('foodName')}
        autoFocus={!old && !form.name}
        autoCorrect={false}
        maxLength={80}
        maxFontSizeMultiplier={1.6}
        style={{ minHeight: 52, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17, backgroundColor: c.card, color: c.text }}
      />
      {unclear && (
        <Card>
          <Text>{t('basisQuestion')}</Text>
          <Segments label={t('basisQuestion')} value={form.basis} onChange={(basis) => edit({ basis })} options={[['100', '100 g'], ['piece', t('onePieceShort')]]} />
        </Card>
      )}
      {form.basis === 'piece' && <Group><NumberRow first title={t('pieceWeight')} unit="g" value={form.piece} onChange={(piece) => edit({ piece })} /></Group>}
      <View style={{ gap: space.s }}>
        <Group title={form.basis === 'piece' ? t('valuesPerPiece') : t('valuesPer100')}>
          {NUTRIENTS.map((k, i) => (
            <NumberRow key={k} first={i === 0} title={t(NUTRIENT_NAME[k])} unit={k === 'calories' ? 'kcal' : 'g'} value={form[k]} onChange={(v) => edit({ [k]: v })} autoFocus={i === 0 && !old && !!before.name} />
          ))}
        </Group>
        <Text variant="small" color="muted">{t('valuesHint')}</Text>
      </View>
      {old?.custom && !day && <Button label={t('deleteFood')} kind="danger" onPress={remove} />}
    </FormPage>
  );
}
