import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';

import { exerciseDomain, exerciseType, findExercise, isAssisted, isBodyweight } from '../../core/exercises';
import { stepTarget, targetOf } from '../../core/targets';
import type { Target } from '../../core/types';
import { haptic } from '../../lib/haptics';
import { exerciseName, t, type TextKey } from '../../lib/i18n';
import { draftActions, fullLibrary, useApp } from '../../state/store';
import { Button, Text } from '../../ui/kit';
import { Stepper } from '../../ui/Stepper';
import { space } from '../../ui/theme';

/** Vorschlag beim ersten Tipp, danach zählt jeder Tipp eins weiter. */
const FIRST: Required<Target> = { sets: 3, repsMin: 8, repsMax: 12 };

const SPOKEN: Record<keyof Target, TextKey> = { sets: 'targetSets', repsMin: 'targetFromLong', repsMax: 'targetToLong' };

export default function TargetScreen() {
  const { exId } = useLocalSearchParams<{ exId: string }>();
  const library = useApp(fullLibrary);
  const draft = useApp((s) => s.draft);
  const exercise = findExercise(library, exId);
  if (!draft || !exercise) return null;

  const target = targetOf(draft, exId);
  // Wiederholungen gibt es nur bei Übungen mit Wiederholungen.
  const strength = exerciseType(library, exercise) === 'strength';
  const entry = { exId, sets: [] };
  const hint = !strength || exerciseDomain(library, exercise) === 'mobility' ? null
    : isAssisted(library, entry) ? 'targetHintAssisted' : isBodyweight(library, entry) ? 'targetHintBodyweight' : 'targetHint';
  const fields: [keyof Target, TextKey][] = [['sets', 'targetSets'], ...(strength ? [['repsMin', 'targetFrom'], ['repsMax', 'targetTo']] as [keyof Target, TextKey][] : [])];
  const step = (field: keyof Target, direction: -1 | 1) => {
    haptic.tap();
    if (target?.[field] || direction < 0) draftActions.setTarget(exId, stepTarget(target, field, direction));
    else if (field === 'sets') draftActions.setTarget(exId, { ...target, sets: FIRST.sets });
    else draftActions.setTarget(exId, { ...target, repsMin: FIRST.repsMin, repsMax: FIRST.repsMax });
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.l, gap: space.m }}>
      <Text variant="title">{exerciseName(exercise.name)}</Text>
      {fields.map(([field, label]) => (
        <Stepper key={field} label={t(label)} spoken={t(SPOKEN[field])} value={target?.[field] ? String(target[field]) : t('targetOpen')} onStep={(d) => step(field, d)} />
      ))}
      {hint && <Text variant="small" color="muted">{t(hint)}</Text>}
      <Button label={t('noteDone')} onPress={() => router.back()} />
      {target && <Button label={t('targetClear')} kind="plain" onPress={() => draftActions.setTarget(exId, null)} />}
    </ScrollView>
  );
}
