import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { entryName, entryType } from '../core/exercises';
import { clock } from '../core/format';
import type { Library, Workout, WorkoutSet } from '../core/types';
import { fillFromGhost, ghostSet, lastTime, setHasData, shouldEaseIn } from '../core/workout';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { restSecOf, useApp, workoutActions } from '../state/store';
import { confirm, menu } from '../ui/dialogs';
import { Card, Icon, IconButton, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { fieldsFor, SetRow, type RowSettings } from './SetRow';

const REST_CHOICES = [60, 90, 120, 150, 180, 240];

export function ExerciseCard({
  library, workout, index, settings, onMessage,
}: { library: Library; workout: Workout; index: number; settings: RowSettings; onMessage: (text: string) => void }) {
  const c = useColors();
  const defaultRest = useApp(restSecOf);
  const entry = workout.exercises[index];
  const type = entryType(library, entry);
  const name = entryName(library, entry);
  const fields = fieldsFor(type, settings);
  const last = lastTime(library, workout, entry);
  const rest = entry.restSec ?? defaultRest;

  const toggle = (k: number) => {
    const set = entry.sets[k];
    if (set.done) {
      haptic.tap();
      workoutActions.uncheckSet(index, k);
      return;
    }
    const easeIn = shouldEaseIn(library, workout);
    const filled = easeIn ? set : fillFromGhost(set, ghostSet(entry.sets, k, last), type);
    if (!setHasData(filled)) {
      haptic.warning();
      onMessage(easeIn && last ? t('easeInFill') : t('fillFirst'));
      return;
    }
    const result = workoutActions.completeSet(index, k, filled);
    haptic.success();
    if (result.kind !== 'done') return;
    if (result.record) onMessage(`${t('newRecord')}: ${result.record.name}`);
    else if (result.next) onMessage(`${t('nextUp')} ${result.next}`);
  };

  const remove = () => {
    const drop = () => workoutActions.removeExercise(index);
    if (entry.sets.some(setHasData)) confirm(t('removeExercise'), t('removeExerciseBody'), t('remove'), drop, true);
    else drop();
  };

  const openMenu = () =>
    menu(name, [
      { label: t('note'), onPress: () => router.push({ pathname: '/note', params: { index } }) },
      ...(type === 'stretch' ? [] : [{ label: `${t('restLength')}: ${clock(rest)}`, onPress: chooseRest }]),
      ...(index > 0 ? [{ label: t('moveUp'), onPress: () => workoutActions.moveExercise(index, -1) }] : []),
      ...(index < workout.exercises.length - 1
        ? [{ label: t('moveDown'), onPress: () => workoutActions.moveExercise(index, 1) }]
        : []),
      { label: t('removeExercise'), onPress: remove, danger: true },
    ]);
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
          <View style={{ width: 52 }} />
        </View>
      )}
      {entry.sets.map((set: WorkoutSet, k: number) => {
        if ((set.type ?? 'N') === 'N') workSets++;
        return (
          <SetRow
            key={k}
            entry={index}
            index={k}
            number={workSets}
            set={set}
            ghost={ghostSet(entry.sets, k, last)}
            type={type}
            fields={fields}
            onToggle={() => toggle(k)}
          />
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
  addSet: {
    height: TOUCH, marginHorizontal: space.l, marginTop: space.s, borderRadius: radius.field, borderCurve: 'continuous',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s,
  },
});
