import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { entryDomain, entryName, findExercise } from '../../core/exercises';
import { isSportEntry, isUnit } from '../../core/sports';
import type { Library, Workout, WorkoutEntry, WorkoutSet } from '../../core/types';
import { isRun } from '../../core/run';
import { isWork } from '../../core/progress';
import { dayText, intervalText, minutesOf, setText, timeText } from '../../features/history';
import { PastUndo } from '../../features/PastUndo';
import { RouteCards } from '../../features/RouteCard';
import { UnitLines } from '../../features/UnitLines';
import { haptic } from '../../lib/haptics';
import { exerciseName, t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { fullLibrary, getState, isReady, langOf, pastActions, unitOf, useApp } from '../../state/store';
import { Button, Card, Icon, Tap, Text } from '../../ui/kit';
import { space, TOUCH } from '../../ui/theme';

/** Arbeitssätze werden wie im Training ohne Aufwärm- und Dropsätze gezählt. */
const workNumber = (sets: WorkoutSet[], k: number) =>
  sets.slice(0, k + 1).filter((s) => (s.type ?? 'N') === 'N').length;

/** Freie und gelöschte Übungen und Mobility haben keine Kurve. */
const hasProgress = (library: Library, workout: Workout, e: WorkoutEntry) =>
  !e.isCustom && e.sets.some(isWork) && !!findExercise(library, e.exId) && entryDomain(library, e, workout) === 'gym';

export default function WorkoutDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const ready = useApp(isReady);
  // Nach dem Löschen steht das Training noch da, bis die Seite weg ist.
  const [removed, setRemoved] = useState<Workout | null>(null);
  const workout = library.workouts.find((w) => w.id === id) ?? removed;
  useEffect(() => () => {
    if (getState().pastUndo?.after) pastActions.forgetUndo();
  }, []);
  if (!workout) return null;
  const minutes = minutesOf(workout);
  const remove = () => {
    if (removed) return;
    haptic.warning();
    setRemoved(workout);
    pastActions.remove(id);
    void syncNow();
    // Die Meldung mit „Rückgängig“ steht im Verlauf.
    router.back();
  };

  const edit = () => {
    // Eine Einheit aus dem Lab hat ihr eigenes Formular mit allen Werten.
    if (isUnit(workout)) return router.push({ pathname: '/sport/unit', params: { workout: id } });
    pastActions.open(id);
    router.push('/history/edit');
  };

  return (
    <View style={{ flex: 1 }}>
      {ready && (
        <Stack.Screen
          options={{
            headerRight: () => (
              <Tap onPress={edit} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
                <Text color="accentText">{t('edit')}</Text>
              </Tap>
            ),
          }}
        />
      )}
      <PastUndo id={id} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <View style={{ gap: space.xs }}>
          <Text variant="hero" accessibilityRole="header">{workout.templateName ?? t('freeWorkout')}</Text>
          <Text color="muted">
            {[dayText(workout), isRun(library, workout) || isUnit(workout) ? timeText(workout.startTime) : minutes && `${minutes} ${t('minutesShort')}`].filter(Boolean).join(' · ')}
          </Text>
          {!!workout.notes && <Text>{workout.notes}</Text>}
        </View>
        {workout.exercises.map((e, i) => (
          <Card key={i} style={{ gap: space.s }}>
            {hasProgress(library, workout, e) ? (
              <Tap
                onPress={() => router.push({ pathname: '/progress/[id]', params: { id: e.exId! } })}
                accessibilityHint={t('showProgress')}
                style={{ minHeight: TOUCH, marginVertical: -space.s, flexDirection: 'row', alignItems: 'center', gap: space.s }}>
                <Text variant="headline" style={{ flex: 1 }}>{exerciseName(entryName(library, e))}</Text>
                <Icon name="chart.line.uptrend.xyaxis" size={17} color="accentText" />
              </Tap>
            ) : <Text variant="headline">{exerciseName(entryName(library, e))}</Text>}
            {!!e.note && <Text variant="small" color="muted">{e.note}</Text>}
            {isSportEntry(e) ? <UnitLines entry={e} /> : e.sets.map((s, k) => (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                <Text color={s.type === 'W' || s.type === 'D' ? 'warn' : 'muted'} style={{ width: TOUCH / 2 }}>
                  {s.type === 'W' ? t('warmupShort') : s.type === 'D' ? t('dropShort') : workNumber(e.sets, k)}
                </Text>
                <Text style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{setText(library, e, s, unit, lang)}</Text>
                {s.pr && (
                  <View accessible accessibilityLabel={t('record')}>
                    <Icon name="trophy.fill" size={15} color="gold" />
                  </View>
                )}
              </View>
            ))}
            {e.hiitSets?.map((done, k) => <Text key={k}>{intervalText(done)}</Text>)}
          </Card>
        ))}
        <RouteCards workout={workout} />
        {ready && !removed && <Button label={t('shareWorkout')} icon="square.and.arrow.up.fill" kind="secondary" onPress={() => router.push({ pathname: '/share/[id]', params: { id } })} />}
        {ready && <Button label={t('deleteWorkout')} kind="danger" onPress={remove} />}
      </ScrollView>
    </View>
  );
}
