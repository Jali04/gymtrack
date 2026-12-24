import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { firstNewExercise } from '../core/effort';
import { clock } from '../core/format';
import type { Workout } from '../core/types';
import { easeInHint, openItems } from '../core/workout';
import { ExerciseCard } from '../features/ExerciseCard';
import { inputRegistry } from '../features/input-registry';
import { KeyboardBar } from '../features/KeyboardBar';
import { RestBar, RestSignal } from '../features/RestBar';
import type { RowSettings } from '../features/SetRow';
import { SetScroll } from '../features/SetScroll';
import { Toast, type Message, type ShowMessage } from '../features/Toast';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { fullLibrary, getState, langOf, showsEffort, unitOf, useApp, workoutActions } from '../state/store';
import { confirm, menu, notice } from '../ui/dialogs';
import { Button, Card, Empty, Icon, IconButton, Tap, Text } from '../ui/kit';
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
  const show = useCallback<ShowMessage>((text, action) => setMessage({ id: Date.now(), text, action }), []);
  const hide = useCallback(() => setMessage(null), []);
  const swapped = useApp((s) => s.swapUndo);
  useEffect(() => {
    if (!swapped) return;
    show(t('swapDone', { name: swapped.name }), { label: t('undo'), onPress: () => workoutActions.undoSwap(swapped) });
    workoutActions.swapSeen();
  }, [swapped, show]);
  const easeIn = easeInHint(library, workout);
  const newExercise = firstNewExercise(library, workout);

  const keyboard = useKeyboardHeight();

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: Platform.OS === 'ios' ? 0 : insets.top }}>
      <Header workout={workout} />
      <View style={{ flex: 1, paddingBottom: keyboard ?? 0 }}>
        <Toast message={message} onDone={hide} />
        <SetScroll count={workout.exercises.length}>
          {easeIn && workout.exercises.length > 0 && <EaseCard kind={easeIn} canSkip={workout.exercises.some((e) => e.eased)} />}
          {!workout.exercises.length && <Empty icon="dumbbell.fill" title={t('emptyWorkout')} body={t('emptyWorkoutBody')} />}
          {workout.exercises.map((e, i) => (
            <ExerciseCard
              key={e.key ?? i}
              library={library}
              workout={workout}
              index={i}
              isNew={i === newExercise}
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
        <Icon name={kind === 'sick' ? 'bed.double.fill' : 'leaf.fill'} color="accentText" />
        <Text variant="small" style={{ flex: 1 }}>{t(EASE_TEXT[kind])}</Text>
      </View>
      {canSkip && (kind === 'break' || kind === 'deload') && <Button label={t('trainNormally')} kind="secondary" onPress={workoutActions.trainNormally} />}
    </Card>
  );
}

function Header({ workout }: { workout: Workout }) {
  const c = useColors();
  const now = useNow();
  return (
    <View style={[styles.header, { borderBottomColor: c.line }]}>
      <IconButton icon="chevron.down" label={t('close')} color="text" onPress={() => router.back()} />
      <View style={styles.headerTitle}>
        <Text variant="headline" numberOfLines={1} accessibilityRole="header">{workout.templateName ?? t('freeWorkout')}</Text>
        <Text variant="small" color="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {clock((now - workout.startTime) / 1000)}
        </Text>
      </View>
      <IconButton icon="ellipsis" label={`${t('more')}: ${t('workout')}`} color="text" onPress={openMenu} />
      <Tap onPress={finish} style={[styles.finish, { backgroundColor: c.accent }]}>
        <Text variant="headline" color="onAccent">{t('finish')}</Text>
      </Tap>
    </View>
  );
}

const addExercise = () => router.push('/exercises');

function openMenu() {
  menu(t('workout'), [
    { label: t('addExercise'), onPress: addExercise },
    { label: t('intervals'), onPress: () => router.push('/intervals') },
    {
      label: t('discard'),
      danger: true,
      // Zwei Dialoge nacheinander: iOS muss den ersten erst schließen.
      onPress: () =>
        setTimeout(
          () => confirm(t('discardTitle'), t('discardBody'), t('discard'), () => {
            router.back();
            workoutActions.discard();
          }, true),
          350,
        ),
    },
  ]);
}

function finish() {
  inputRegistry.close();
  workoutActions.stopHolds();
  const workout = getState().current;
  if (!workout) return;
  const open = openItems(workout);
  if (!open.hasData) {
    notice(t('nothingLogged'), t('nothingLoggedBody'));
    return;
  }
  const save = (keepUnchecked: boolean) => {
    const done = workoutActions.finish(keepUnchecked);
    haptic.success();
    void syncNow();
    if (done) router.replace({ pathname: '/summary', params: { id: done.id } });
  };
  const lost = [
    open.incompleteSets === 1 ? t('finishIncompleteOne') : open.incompleteSets ? t('finishIncomplete', { n: open.incompleteSets }) : '',
    open.emptyExercises ? t('finishEmpty') : '',
  ].filter(Boolean).join('\n');
  if (!open.uncheckedSets) {
    confirm(t('finishTitle'), lost, t('finish'), () => save(true));
    return;
  }
  const title = open.uncheckedSets === 1
    ? t('finishUncheckedShortOne')
    : t('finishUncheckedShort', { n: open.uncheckedSets });
  menu([title, lost].filter(Boolean).join('\n'), [
    { label: t('finishKeep'), onPress: () => save(true) },
    // Ohne einen einzigen abgehakten Satz bliebe nichts übrig.
    ...(open.checkedSets ? [{ label: t('finishDrop'), onPress: () => save(false) }] : []),
  ]);
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s, paddingVertical: space.s, gap: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  finish: { minHeight: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, justifyContent: 'center' },
});
