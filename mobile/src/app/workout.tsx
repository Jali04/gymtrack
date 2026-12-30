import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isRunEntry } from '../core/run';
import { firstNewExercise } from '../core/effort';
import { clock } from '../core/format';
import type { Workout } from '../core/types';
import { easeInHint, isCalm } from '../core/workout';
import { ExerciseCard } from '../features/ExerciseCard';
import { askDiscard, finishWorkout } from '../features/finish';
import { inputRegistry } from '../features/input-registry';
import { KeyboardBar } from '../features/KeyboardBar';
import { openMusic } from '../features/music';
import { RunCard } from '../features/Movement';
import { RestBar, RestSignal } from '../features/RestBar';
import type { RowSettings } from '../features/SetRow';
import { SetScroll } from '../features/SetScroll';
import { Toast, type Message, type ShowMessage } from '../features/Toast';
import { haptic } from '../lib/haptics';
import { exerciseName, t } from '../lib/i18n';
import { useRun } from '../state/run';
import { fullLibrary, langOf, showsEffort, unitOf, useApp, workoutActions } from '../state/store';
import { menu } from '../ui/dialogs';
import { Button, Card, Empty, Icon, IconButton, Tap, Text } from '../ui/kit';
import { Fill } from '../ui/motion';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { useKeyboardHeight } from '../ui/useKeyboardHeight';
import { useNow } from '../ui/useNow';

export default function WorkoutScreen() {
  const workout = useApp((s) => s.current);
  // Während das Blatt nach dem Beenden zugeht, gibt es kein Training mehr.
  return workout ? <ActiveWorkout workout={workout} /> : null;
}

function ActiveWorkout({ workout }: { workout: Workout }) {
  useKeepAwake();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const effort = useApp(showsEffort);
  const settings: RowSettings = { unit, lang, effort };
  const [message, setMessage] = useState<Message | null>(null);
  const show = useCallback<ShowMessage>((text, action, record) => setMessage({ id: Date.now(), text, action, record }), []);
  const hide = useCallback(() => setMessage(null), []);
  const swapped = useApp((s) => s.swapUndo);
  useEffect(() => {
    if (!swapped) return;
    show(t('swapDone', { name: exerciseName(swapped.name) }), { label: t('undo'), onPress: () => workoutActions.undoSwap(swapped) });
    workoutActions.swapSeen();
  }, [swapped, show]);
  const easeIn = easeInHint(library, workout);
  const calm = isCalm(library, workout, easeIn);
  const newExercise = firstNewExercise(library, workout);

  // Wurde die Laufübung gelöscht oder getauscht, führt nur noch diese Karte zum Lauf.
  const { run } = useRun();
  const strayRun = run?.into?.workoutId === workout.id && !workout.exercises.some((e) => isRunEntry(library, e));

  const keyboard = useKeyboardHeight();

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: Platform.OS === 'ios' ? 0 : insets.top }}>
      <Header workout={workout} />
      <View style={{ flex: 1, paddingBottom: keyboard ?? 0 }}>
        <Toast message={message} onDone={hide} />
        <SetScroll count={workout.exercises.length}>
          {easeIn && workout.exercises.length > 0 && <EaseCard kind={easeIn} canSkip={workout.exercises.some((e) => e.eased || e.goal)} />}
          {strayRun && <RunCard />}
          {!workout.exercises.length && <Empty icon="dumbbell.fill" title={t('emptyWorkout')} body={t('emptyWorkoutBody')} />}
          {workout.exercises.map((e, i) => (
            <ExerciseCard
              key={e.key ?? i}
              library={library}
              workout={workout}
              index={i}
              isNew={i === newExercise}
              calm={calm}
              settings={settings}
              onMessage={show}
            />
          ))}
          <Button
            label={t('addExercise')}
            icon="plus"
            kind={workout.exercises.length ? 'secondary' : 'primary'}
            onPress={addExercise}
          />
        </SetScroll>
        <RestSignal />
        {keyboard == null ? <RestBar /> : <KeyboardBar onMessage={show} />}
      </View>
    </View>
  );
}

const EASE_TEXT = { sick: 'easeInSick', claude: 'easeInClaude', break: 'easeIn', deload: 'easeInDeload' } as const;

function EaseCard({ kind, canSkip }: { kind: keyof typeof EASE_TEXT; canSkip: boolean }) {
  return (
    <Card style={{ gap: space.m }}>
      <View style={{ flexDirection: 'row', gap: space.m }}>
        <Icon name={kind === 'sick' ? 'bed.double.fill' : 'leaf.fill'} color={kind === 'sick' ? 'red' : kind === 'deload' ? 'teal' : 'accentText'} />
        <Text variant="small" style={{ flex: 1 }}>{t(EASE_TEXT[kind])}</Text>
      </View>
      {canSkip && kind !== 'sick' && <Button label={t('trainNormally')} kind="secondary" onPress={workoutActions.trainNormally} />}
    </Card>
  );
}

/** So breit ist ein iPhone ab der 12 ohne mini. */
const WIDE = 390;

function Header({ workout }: { workout: Workout }) {
  const c = useColors();
  const now = useNow();
  const sets = workout.exercises.flatMap((e) => e.sets);
  const done = sets.filter((s) => s.done).length;
  // Auf schmalen Handys und bei großer Schrift bliebe für den Namen kein Platz, dort steht die Musik im Menü.
  const { width, fontScale } = useWindowDimensions();
  const wide = width / fontScale >= WIDE;
  return (
    <>
      <View style={styles.header}>
        <IconButton icon="chevron.down" label={t('close')} color="text" onPress={() => router.back()} />
        <View style={styles.headerTitle}>
          <Text variant="headline" numberOfLines={1} accessibilityRole="header">{workout.templateName ?? t('freeWorkout')}</Text>
          <Text variant="small" color="muted" numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'] }}>
            {[clock((now - workout.startTime) / 1000), sets.length > 0 && t('setsDone', { n: done, of: sets.length })].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {wide && <IconButton icon="music.note" label={t('musicOpen')} color="text" onPress={openMusic} />}
        <IconButton icon="ellipsis" label={`${t('more')}: ${t('workout')}`} color="text" onPress={() => openMenu(!wide)} />
        <Tap onPress={() => finishWorkout('replace')} style={[styles.finish, { backgroundColor: c.accent }]}>
          <Text variant="headline" color="onAccent">{t('finish')}</Text>
        </Tap>
      </View>
      <View style={[styles.progress, { backgroundColor: c.line }]}>
        <Fill part={sets.length ? done / sets.length : 0} color={c.accentText} />
      </View>
    </>
  );
}

const addExercise = () => router.push('/exercises');

function openMenu(music: boolean) {
  menu(t('workout'), [
    { label: t('addExercise'), onPress: addExercise },
    { label: t('intervals'), onPress: () => router.push('/intervals') },
    // Das Menü muss zu sein, bevor iOS ein Blatt darüber öffnet.
    ...(music ? [{ label: t('musicOpen'), onPress: () => setTimeout(openMusic, 350) }] : []),
    {
      label: t('discard'),
      danger: true,
      // Zwei Dialoge nacheinander: iOS muss den ersten erst schließen.
      onPress: () => setTimeout(() => askDiscard(() => router.back()), 350),
    },
  ]);
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s, paddingVertical: space.s, gap: space.s,
  },
  progress: { height: 3 },
  headerTitle: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  finish: { minHeight: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, justifyContent: 'center' },
});
