import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { moreWeightHint, setToRate } from '../core/effort';
import { entryName, entryType } from '../core/exercises';
import { clock, weightText } from '../core/format';
import type { Library, Workout, WorkoutSet } from '../core/types';
import { ghostSet, isEmpty, lastTime, setHasData } from '../core/workout';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { restSecFor, useApp, workoutActions } from '../state/store';
import { confirm, menu } from '../ui/dialogs';
import { Card, Icon, IconButton, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { toggleSet } from './check-set';
import { inputRegistry } from './input-registry';
import { EffortPicker, fieldsFor, SetRow, type RowSettings } from './SetRow';
import type { ShowMessage } from './Toast';

const REST_CHOICES = [60, 90, 120, 150, 180, 240];

export function ExerciseCard({
  library, workout, index, settings, onMessage,
}: { library: Library; workout: Workout; index: number; settings: RowSettings; onMessage: ShowMessage }) {
  const c = useColors();
  const entry = workout.exercises[index];
  const type = entryType(library, entry);
  const name = entryName(library, entry);
  const fields = fieldsFor(type, settings);
  const last = lastTime(library, workout, entry);
  const rest = useApp((s) => restSecFor(s, entry));
  const effort = settings.effort && type === 'strength';
  const toRate = effort ? setToRate(workout) : null;
  const [rating, setRating] = useState<string | null>(null);
  const hint = moreWeightHint(library, workout, entry, settings.unit);
  const hasWarmup = entry.sets.some((s) => s.type === 'W');

  const removeSet = (k: number) => {
    const set = entry.sets[k];
    haptic.warning();
    // Ein offenes Feld gehört sonst plötzlich zum nachgerückten Satz.
    inputRegistry.close();
    workoutActions.removeSet(index, k);
    if ([set.weight, set.reps, set.km, set.time, set.minutes, set.secs].some((v) => !isEmpty(v))) {
      onMessage(t('setDeleted'), { label: t('undo'), onPress: () => workoutActions.restoreSet(index, k, set) });
    }
  };

  const remove = () => {
    const drop = () => workoutActions.removeExercise(index);
    if (entry.sets.some(setHasData)) confirm(t('removeExercise'), t('removeExerciseBody'), t('remove'), drop, true);
    else drop();
  };

  const openMenu = () =>
    menu(name, [
      { label: t('note'), onPress: () => router.push({ pathname: '/note', params: { index } }) },
      ...(type === 'strength' && !hasWarmup ? [{ label: t('addWarmup'), onPress: addWarmup }] : []),
      ...(type === 'strength' ? [{ label: t('plates'), onPress: () => router.push({ pathname: '/plates', params: { index } }) }] : []),
      ...(type === 'stretch' ? [] : [{ label: `${t('restLength')}: ${clock(rest)}`, onPress: chooseRest }]),
      ...(index > 0 ? [{ label: t('moveUp'), onPress: () => workoutActions.moveExercise(index, -1) }] : []),
      ...(index < workout.exercises.length - 1
        ? [{ label: t('moveDown'), onPress: () => workoutActions.moveExercise(index, 1) }]
        : []),
      { label: t('removeExercise'), onPress: remove, danger: true },
    ]);
  const addWarmup = () => {
    inputRegistry.close();
    if (workoutActions.addWarmup(index)) haptic.tap();
    else onMessage(t('warmupNoWeight'));
  };
  const chooseRest = () =>
    // Zwei Menüs nacheinander: iOS muss das erste erst schließen.
    setTimeout(
      () => menu(t('restLength'), REST_CHOICES.map((sec) => ({ label: clock(sec), onPress: () => workoutActions.setRest(index, sec) }))),
      350,
    );

  let workSets = 0;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          {entry.supersetGroup && <Text variant="label" color="warn">{t('superset')}</Text>}
          <Text variant="title" accessibilityRole="header">{name}</Text>
          {last && <LastTimeLine text={lastTimeText(last)} />}
          {hint && (
            <Text variant="small" color="accentText">
              {hint.weightKg == null
                ? t('moreWeightOpen')
                : t('moreWeight', { weight: `${weightText(hint.weightKg, settings.unit, settings.lang)} ${settings.unit}` })}
            </Text>
          )}
        </View>
        <IconButton icon="ellipsis" label={`${t('more')}: ${name}`} onPress={openMenu} />
      </View>
      {!!entry.note && <Text variant="small" color="muted" style={styles.note}>{entry.note}</Text>}

      {entry.sets.length > 0 && (
        <View style={styles.columns}>
          <View style={{ width: TOUCH }} />
          {fields.map((f) => (
            <Text key={f.key} variant="label" color="muted" style={styles.column}>{f.label}</Text>
          ))}
          {effort && <Text variant="label" color="muted" numberOfLines={1} style={styles.effortColumn}>{t('effortColumn')}</Text>}
          <View style={{ width: 52 }} />
        </View>
      )}
      {entry.sets.map((set: WorkoutSet, k: number) => {
        if ((set.type ?? 'N') === 'N') workSets++;
        return (
          <Fragment key={set.key ?? k}>
          <SetRow
            entry={index}
            index={k}
            number={workSets}
            set={set}
            ghost={ghostSet(entry.sets, k, last)}
            type={type}
            fields={fields}
            effort={effort}
            onEffort={() => setRating(rating === set.key ? null : set.key ?? null)}
            onToggle={() => toggleSet(index, k, onMessage)}
            onRemove={() => removeSet(k)}
          />
          {effort && set.type !== 'W' && (rating ? rating === set.key : toRate === set) && (
            <EffortPicker entry={index} index={k} set={set} onDone={() => setRating(null)} />
          )}
          </Fragment>
        );
      })}

      <Tap
        onPress={() => {
          haptic.tap();
          workoutActions.addSet(index, type);
        }}
        accessibilityLabel={`${t('addSet')}: ${name}`}
        style={[styles.addSet, { backgroundColor: c.field }]}>
        <Icon name="plus" size={15} />
        <Text variant="headline">{t('addSet')}</Text>
      </Tap>
    </Card>
  );
}

function LastTimeLine({ text }: { text: string }) {
  return <Text variant="small" color="muted">{text}</Text>;
}

function lastTimeText(last: { date: number; otherDay: string | null }): string {
  const date = new Date(last.date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  const day = last.otherDay == null ? '' : ` ${t('from')} ${last.otherDay || t('freeWorkout')}`;
  return `${t('lastTime')}: ${date}${day}`;
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 0, paddingBottom: space.m, gap: 0, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: space.l, paddingRight: space.s, paddingBottom: space.s },
  note: { paddingHorizontal: space.l, paddingBottom: space.s },
  columns: { flexDirection: 'row', gap: space.s, paddingHorizontal: space.s, paddingBottom: space.xs },
  column: { flex: 1, textAlign: 'center' },
  effortColumn: { width: TOUCH, textAlign: 'center' },
  addSet: {
    height: TOUCH, marginHorizontal: space.l, marginTop: space.s, borderRadius: radius.field, borderCurve: 'continuous',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s,
  },
});
