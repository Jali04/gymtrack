import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { ACTIVITIES, AGE_RANGE, AIMS, canLose, goalProblem, HEIGHT_RANGE, loseCarefully, SEXES, suggestGoals, WEIGHT_LIMITS, type Activity, type Aim, type BodyData, type Sex } from '../../core/calorie-goal';
import { measurementsOf } from '../../core/body';
import { numberText, toKg, weightIn } from '../../core/format';
import { parseAmount } from '../../core/supplements';
import { kcalText } from '../../features/food';
import { NutrientSummary } from '../../features/NutrientSummary';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { GUEST, storage } from '../../state/storage';
import { fullLibrary, langOf, nutritionReady, saveNutritionGoals, unitOf, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Group, Icon, Row, Text } from '../../ui/kit';
import { NumberRow } from '../../ui/NumberRow';
import { Segments } from '../../ui/Segments';
import { space } from '../../ui/theme';

const SEX_NAME: Record<Sex, TextKey> = { male: 'sexMale', female: 'sexFemale', none: 'sexNone' };
const AIM_NAME: Record<Aim, TextKey> = { maintain: 'aimMaintain', lose: 'aimLose', gain: 'aimGain' };
const ACTIVITY_NAME: Record<Activity, [TextKey, TextKey]> = {
  low: ['activityLow', 'activityLowHint'], light: ['activityLight', 'activityLightHint'], medium: ['activityMedium', 'activityMediumHint'], high: ['activityHigh', 'activityHighHint'],
};

/** Schlägt Richtwerte vor. Die Angaben bleiben auf dem Gerät. */
export default function Calculator() {
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const unit = useApp(unitOf);
  const ready = useApp(nutritionReady);
  const scope = useApp((s) => s.scope);
  const measured = measurementsOf(library)[0]?.weight;
  const [before] = useState(() => {
    const saved = storage.body(scope);
    const weight = measured ?? saved.weight;
    const value = (n?: number) => (n ? numberText(n, lang, 1) : '');
    return {
      weight: weight ? value(weightIn(weight, unit)) : '', height: value(saved.height), age: value(saved.age),
      sex: saved.sex ?? ('' as Sex | ''), activity: saved.activity ?? ('' as Activity | ''), aim: saved.aim ?? ('maintain' as Aim), slow: saved.slow ?? false,
    };
  });
  const [form, setForm] = useState(before);
  const left = useRef(false);
  const edit = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const within = (n: number | null, [from, to]: readonly [number, number]) => (n != null && n >= from && n <= to ? n : null);
  const kg = parseAmount(form.weight, lang, 1000);
  const weight = within(kg && toKg(String(kg), unit), WEIGHT_LIMITS);
  const height = within(parseAmount(form.height, lang), HEIGHT_RANGE);
  const typedAge = parseAmount(form.age, lang);
  const age = within(typedAge, AGE_RANGE);
  const tooYoung = typedAge != null && form.age.length > 1 && typedAge < AGE_RANGE[0];
  const tooOld = typedAge != null && typedAge > AGE_RANGE[1];
  const thin = !!weight && !!height && !canLose({ weight, height });
  const body: BodyData | null = weight && height && age && form.sex && form.activity
    ? { weight, height, age, sex: form.sex, activity: form.activity, aim: form.aim, slow: form.slow } : null;
  const careful = !thin && !!weight && !!height && loseCarefully({ weight, height });
  const result = body && suggestGoals(body);
  const problem = body && result && goalProblem(result.goals.calories, body.sex);
  const limits = [
    form.weight.length > 1 && !weight && t('weightInvalid', { from: Math.ceil(weightIn(WEIGHT_LIMITS[0], unit)), to: Math.floor(weightIn(WEIGHT_LIMITS[1], unit)), unit }),
    form.height.length > 2 && !height && t('heightInvalid', { from: HEIGHT_RANGE[0], to: HEIGHT_RANGE[1] }),
    tooYoung && t('ageTooYoung'),
    tooOld && t('ageTooOld'),
  ].filter(Boolean);

  const leave = (action: () => void) => {
    if (left.current) return;
    left.current = true;
    action();
  };
  const cancel = () => {
    if (JSON.stringify(form) !== JSON.stringify(before)) confirm(t('discardChanges'), '', t('intervalDiscard'), () => leave(() => router.back()), true, t('keepEditing'));
    else leave(() => router.back());
  };
  const save = () => {
    if (!body || !result) return;
    if (problem === 'tooLow') {
      haptic.warning();
      return AccessibilityInfo.announceForAccessibility(t('goalTooLow'));
    }
    const write = () => leave(() => {
      haptic.success();
      // Ein gemessenes Gewicht steht schon bei den Messungen.
      storage.saveBody(scope, { ...body, weight: measured ? undefined : body.weight });
      saveNutritionGoals(result.goals);
      syncSoon();
      // Auch die Richtwerte dahinter sind damit fertig.
      router.dismiss(2);
    });
    if (problem) confirm(t('goalLowTitle'), t('goalLowBody'), t('saveAnyway'), write);
    else write();
  };

  return (
    <FormPage title={t('calculateGoals')} action={t('useGoals')} disabled={!ready || !result} onCancel={cancel} onSave={save}>
      <View style={{ gap: space.s }}>
        <Group>
          <NumberRow first title={t('bodyWeight')} unit={unit} value={form.weight} onChange={(v) => edit({ weight: v })} />
          <NumberRow title={t('height')} unit="cm" value={form.height} onChange={(v) => edit({ height: v })} maxLength={5} />
          <NumberRow title={t('age')} unit={t('years')} value={form.age} onChange={(v) => edit({ age: v })} maxLength={3} />
        </Group>
        {limits.map((text) => <Text key={String(text)} variant="small" color="danger">{text}</Text>)}
      </View>
      <View style={{ gap: space.s }}>
        <Text variant="label" color="muted" accessibilityRole="header" style={{ marginLeft: space.l }}>{t('sexTitle')}</Text>
        <Segments label={t('sexTitle')} value={form.sex} onChange={(sex) => edit({ sex })} options={SEXES.map((s) => [s, t(SEX_NAME[s])] as const)} />
        <Text variant="small" color="muted">{t('sexHint')}</Text>
      </View>
      <Group title={t('activityTitle')}>
        {ACTIVITIES.map((a, i) => (
          <Row
            key={a}
            first={i === 0}
            title={t(ACTIVITY_NAME[a][0])}
            detail={t(ACTIVITY_NAME[a][1])}
            selected={form.activity === a}
            right={form.activity === a ? <Icon name="checkmark" size={18} color="accentText" /> : <View />}
            onPress={() => {
              haptic.tap();
              edit({ activity: a });
            }}
          />
        ))}
      </Group>
      <View style={{ gap: space.s }}>
        <Text variant="label" color="muted" accessibilityRole="header" style={{ marginLeft: space.l }}>{t('aimTitle')}</Text>
        <Segments label={t('aimTitle')} value={form.aim} onChange={(aim) => edit({ aim })} options={AIMS.map((a) => [a, t(AIM_NAME[a])] as const)} />
        {form.aim === 'lose' && !thin && !careful && (
          <>
            <Text variant="label" color="muted" accessibilityRole="header" style={{ marginLeft: space.l }}>{t('paceTitle')}</Text>
            <Segments label={t('paceTitle')} value={form.slow ? 'slow' : 'normal'} onChange={(p) => edit({ slow: p === 'slow' })} options={[['normal', t('paceNormal')], ['slow', t('paceSlow')]]} />
          </>
        )}
        {form.aim === 'lose' && careful && <Text variant="small" color="warn">{t('loseCareful')}</Text>}
        {form.aim === 'lose' && thin && <Text variant="small" color="warn">{t('noDeficit')}</Text>}
      </View>
      <Text variant="small" color="muted">{t(scope === GUEST ? 'bodyStaysHere' : 'bodyStaysAccount')}</Text>
      {result ? (
        <View style={{ gap: space.s }}>
          <Text variant="label" color="muted" accessibilityRole="header" style={{ marginLeft: space.l }}>{t('suggestion')}</Text>
          <NutrientSummary values={result.goals} />
          <Text variant="small" color="muted">{t('burnedEstimate', { kcal: kcalText(result.burned) })}{result.raised && !result.holds ? ` ${t('goalRaised')}` : ''}</Text>
          {result.holds && <Text variant="small" color="warn">{t('goalHolds')}</Text>}
          {problem === 'tooLow' && <Text variant="small" color="danger">{t('goalTooLow')}</Text>}
        </View>
      ) : <Text color="muted">{t('fillAll')}</Text>}
      <Text variant="small" color="muted">{t('goalsSafety')}</Text>
    </FormPage>
  );
}
