import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { partnersOf } from '../core/arrange';
import { plannedByClaude } from '../core/ease';
import { moreWeightHint, setToRate } from '../core/effort';
import { entryName, entryType, findExercise, isAssisted, isBodyweight, usesPlates } from '../core/exercises';
import { clock, weightText } from '../core/format';
import type { Library, Workout, WorkoutEntry, WorkoutSet } from '../core/types';
import { entryTarget } from '../core/targets';
import { ghostSet, entryHasData, isEmpty, lastTime } from '../core/workout';
import { haptic } from '../lib/haptics';
import { exerciseName, locale, t } from '../lib/i18n';
import { hasRest, restSecFor, useApp, workoutActions } from '../state/store';
import { targetText } from './history';
import { confirm, menu } from '../ui/dialogs';
import { Card, Icon, IconButton, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { toggleSet } from './check-set';
import { intervalText } from './history';
import { toggleHold } from './hold';
import { inputRegistry } from './input-registry';
import { EffortPicker, fieldsFor, SetRow, type RowSettings } from './SetRow';
import type { ShowMessage } from './Toast';

const REST_CHOICES = [60, 90, 120, 150, 180, 240];

function easedText({ eased, goal }: WorkoutEntry): string {
  if (!eased) return '';
  if (!goal) return t('easedOpen');
  if (eased.weight) return t(eased.sets < 1 ? 'easedWeightSets' : 'easedWeight', { p: Math.round(eased.weight * 100) });
  return eased.reps ? t(eased.sets < 1 ? 'easedRepsSets' : 'easedReps') : t('easedSets');
}

export function ExerciseCard({
  library, workout, index, isNew, settings, onMessage,
}: { library: Library; workout: Workout; index: number; isNew: boolean; settings: RowSettings; onMessage: ShowMessage }) {
  const entry = workout.exercises[index];
  const type = entryType(library, entry);
  const name = exerciseName(entryName(library, entry));
  const exercise = entry.isCustom ? undefined : findExercise(library, entry.exId);
  const fields = fieldsFor(type, settings);
  const last = lastTime(library, workout, entry);
  const rest = useApp((s) => restSecFor(s, entry));
  const effort = settings.effort && type === 'strength';
  const toRate = effort ? setToRate(workout) : null;
  // Gefragt wird automatisch nach dem letzten Satz. Von Hand geöffnet oder
  // geschlossen gilt nur, bis der nächste Satz abgehakt ist.
  const auto = toRate?.key ?? null;
  const [manual, setManual] = useState<{ during: string | null; open: string | null } | null>(null);
  const asked = manual?.during === auto ? manual.open : auto;
  const hint = moreWeightHint(library, workout, entry, settings.unit);
  const target = entryTarget(library, workout, entry);
  const claude = workout.normal || entry.isCustom ? null : plannedByClaude(library, entry.exId, workout.startTime);
  const canWarmUp = type === 'strength' && !entry.sets.some((s) => s.type === 'W') &&
    !isBodyweight(library, entry) && !isAssisted(library, entry);

  const removeSet = (k: number) => {
    const set = entry.sets[k];
    haptic.warning();
    // Ein offenes Feld gehört sonst plötzlich zum nachgerückten Satz.
    inputRegistry.close();
    workoutActions.removeSet(index, k);
    if ([set.weight, set.reps, set.km, set.time, set.minutes, set.secs].some((v) => !isEmpty(v))) {
      onMessage(t('setDeleted'), { label: t('undo'), onPress: () => workoutActions.restoreSet(entry.key, k, set) });
    }
  };

  const remove = () => {
    const drop = () => workoutActions.removeExercise(index);
    if (entryHasData(entry)) confirm(t('removeExercise'), t('removeExerciseBody'), t('remove'), drop, true);
    else drop();
  };

  const partners = partnersOf(workout.exercises, index);
  const others = workout.exercises.map((e, i) => ({ e, i })).filter(({ e, i }) => i !== index && !partners.includes(e));
  // Zwei Menüs nacheinander: iOS muss das erste erst schließen.
  const submenu = (...args: Parameters<typeof menu>) => setTimeout(() => menu(...args), 350);
  const chooseSuperset = () => submenu(t('superset'), [
    ...others.map(({ e, i }) => ({
      label: t(e.supersetGroup ? 'supersetTake' : 'supersetPair', { name: exerciseName(entryName(library, e)) }),
      onPress: () => {
        inputRegistry.close();
        haptic.success();
        workoutActions.linkSuperset(index, i);
        onMessage(t('supersetLinked', { name: exerciseName(entryName(library, e)) }));
      },
    })),
    ...(partners.length ? [{
      label: t('supersetEnd'),
      onPress: () => {
        inputRegistry.close();
        haptic.tap();
        workoutActions.unlinkSuperset(index);
        onMessage(t('supersetEnded'));
      },
    }] : []),
  ]);
  const swap = () => {
    inputRegistry.close();
    router.push({ pathname: '/exercises', params: { for: 'swap', key: entry.key } });
  };

  const moves = [
    ...(index > 0 ? [{ label: t('moveUp'), onPress: () => workoutActions.moveExercise(index, -1) }] : []),
    ...(index < workout.exercises.length - 1 ? [{ label: t('moveDown'), onPress: () => workoutActions.moveExercise(index, 1) }] : []),
  ];

  const openMenu = () =>
    menu(name, [
      { label: t('note'), onPress: () => router.push({ pathname: '/note', params: { index } }) },
      { label: t('swapExercise'), onPress: swap },
      ...(workout.exercises.length > 1 ? [{ label: t('supersetMenu'), onPress: chooseSuperset }] : []),
      ...(canWarmUp ? [{ label: t('addWarmup'), onPress: addWarmup }] : []),
      ...(type === 'strength' && usesPlates(library, entry) ? [{ label: t('plates'), onPress: () => router.push({ pathname: '/plates', params: { index } }) }] : []),
      ...(type === 'cardio' || type === 'time' ? [{ label: t('intervals'), onPress: () => router.push({ pathname: '/intervals', params: { index } }) }] : []),
      ...(type === 'stretch' ? [] : [{ label: `${t('restLength')}: ${hasRest(library, workout, entry) ? clock(rest) : t('off')}`, onPress: chooseRest }]),
      ...(moves.length > 1 ? [{ label: t('moveMenu'), onPress: () => submenu(name, moves) }] : moves),
      ...(exercise ? [{ label: t('editExercise'), onPress: () => router.push({ pathname: '/exercise/edit', params: { id: exercise.id } }) }] : []),
      { label: t('removeExercise'), onPress: remove, danger: true },
    ]);
  const addWarmup = () => {
    inputRegistry.close();
    const result = workoutActions.addWarmup(index);
    if (result === 'added') haptic.tap();
    else onMessage(t(result === 'noWeight' ? 'warmupNoWeight' : 'warmupTooLight'));
  };
  const chooseRest = () => submenu(t('restLength'), [
    { label: t(hasRest(library, workout, { ...entry, restSec: undefined }) ? 'restAuto' : 'off'), onPress: () => workoutActions.setRest(index, null) },
    ...REST_CHOICES.map((sec) => ({ label: clock(sec), onPress: () => workoutActions.setRest(index, sec) })),
  ]);

  const counts = { N: 0, W: 0, D: 0 };
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          {partners.length > 0 && (
            <View style={styles.superset}>
              <Icon name="link" size={13} color="warn" />
              <Text variant="label" color="warn" style={{ flex: 1 }}>{t('supersetNamed', { name: partners.map((e) => exerciseName(entryName(library, e))).join(', ') })}</Text>
            </View>
          )}
          <Text variant="title" accessibilityRole="header">{name}</Text>
          {!!exercise?.notes && <Text variant="small" color="muted" numberOfLines={3}>{exercise.notes}</Text>}
          {target && <Text variant="small" color="muted">{`${t('target')}: ${targetText(target)}`}</Text>}
          {last && <LastTimeLine text={lastTimeText(last)} />}
          {(claude ? !!(claude.note || entry.goal) : entry.eased && easedText(entry) !== '') && (
            <Text variant="small" color="accentText">
              {claude ? claude.note ?? t('byClaude') : easedText(entry)}
            </Text>
          )}
          {isNew && <Text variant="small" color="accentText">{t('newExerciseHint')}</Text>}
          {hint && (
            <Text variant="small" color="accentText">
              {hint.bodyweight ? t('reachedBodyweight') : hint.weightKg == null
                ? t(hint.reached ? 'reachedOpen' : 'moreWeightOpen')
                : t(hint.reached ? 'reached' : 'moreWeight', { weight: `${weightText(hint.weightKg, settings.unit, settings.lang)} ${settings.unit}` })}
            </Text>
          )}
        </View>
        <IconButton icon="ellipsis" label={`${t('more')}: ${name}`} onPress={openMenu} />
      </View>
      {!!entry.note && <Text variant="small" color="muted" style={styles.note}>{entry.note}</Text>}

      {entry.sets.length > 0 && (
        <Columns fields={fields} effort={effort} timed={type === 'isometric' || type === 'time' || type === 'stretch'} checkable />
      )}
      {entry.sets.map((set: WorkoutSet, k: number) => {
        const number = ++counts[set.type ?? 'N'];
        const asking = effort && set.type !== 'W' && !!set.key && asked === set.key;
        return (
          <Fragment key={set.key ?? k}>
            <SetRow
              entry={index}
              index={k}
              number={number}
              set={set}
              ghost={ghostSet(entry, k, last)}
              type={type}
              fields={fields}
              effort={effort}
              asking={asking}
              onEffort={() => {
                inputRegistry.close();
                setManual({ during: auto, open: asking ? null : set.key ?? null });
              }}
              onHold={() => toggleHold(index, k, !!set.holdAt, onMessage)}
              onToggle={() => toggleSet(index, k, onMessage)}
              onRemove={() => removeSet(k)}
            />
            {asking && (
              <EffortPicker
                entry={index}
                index={k}
                set={set}
                // Gelöscht heißt: nicht gleich wieder fragen.
                onDone={(cleared) => setManual(cleared ? { during: set.key!, open: null } : null)}
              />
            )}
          </Fragment>
        );
      })}

      <IntervalRows entry={entry} onRemove={(k) => workoutActions.removeIntervals(index, k)} />
      <AddSet name={name} onPress={() => workoutActions.addSet(index, type)} />
    </Card>
  );
}

export function Columns({
  fields, effort, timed, checkable,
}: { fields: ReturnType<typeof fieldsFor>; effort: boolean; timed?: boolean; checkable?: boolean }) {
  return (
    <View style={styles.columns}>
      <View style={{ width: TOUCH }} />
      {fields.map((f) => (
        <Text key={f.key} variant="label" color="muted" maxFontSizeMultiplier={1.3} style={[styles.column, { flex: f.flex ?? 1 }]}>{f.label}</Text>
      ))}
      {timed && <View style={{ width: TOUCH }} />}
      {effort && <Text variant="label" color="muted" numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.effortColumn}>{t('effortColumn')}</Text>}
      {checkable && <View style={{ width: 52 }} />}
    </View>
  );
}

export function IntervalRows({ entry, onRemove }: { entry: WorkoutEntry; onRemove: (k: number) => void }) {
  return entry.hiitSets?.map((done, k) => (
    <View key={k} style={styles.intervals}>
      <Text style={{ flex: 1 }}>{intervalText(done)}</Text>
      <IconButton
        icon="trash.fill"
        label={t('intervalRemove')}
        onPress={() => confirm(t('intervalRemove'), intervalText(done), t('remove'), () => onRemove(k), true)}
      />
    </View>
  ));
}

export function AddSet({ name, onPress }: { name: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Tap
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      accessibilityLabel={`${t('addSet')}: ${name}`}
      style={[styles.addSet, { backgroundColor: c.field }]}>
      <Icon name="plus" size={15} />
      <Text variant="headline">{t('addSet')}</Text>
    </Tap>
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

export const styles = StyleSheet.create({
  card: { paddingHorizontal: 0, paddingBottom: space.m, gap: 0, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: space.l, paddingRight: space.s, paddingBottom: space.s },
  superset: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  note: { paddingHorizontal: space.l, paddingBottom: space.s },
  columns: { flexDirection: 'row', gap: space.s, paddingHorizontal: space.s, paddingBottom: space.xs },
  column: { textAlign: 'center' },
  intervals: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, paddingRight: space.s },
  effortColumn: { width: TOUCH, textAlign: 'center' },
  addSet: {
    height: TOUCH, marginHorizontal: space.l, marginTop: space.s, borderRadius: radius.field, borderCurve: 'continuous',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s,
  },
});
