import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { InputAccessoryView, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clock } from '../core/format';
import type { Workout } from '../core/types';
import { openItems, shouldEaseIn } from '../core/workout';
import { ExerciseCard } from '../features/ExerciseCard';
import { ACCESSORY_ID, inputRegistry } from '../features/input-registry';
import { RestBar } from '../features/RestBar';
import type { RowSettings } from '../features/SetRow';
import { Toast, type Message } from '../features/Toast';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { fullLibrary, langOf, showsEffort, unitOf, useApp, workoutActions } from '../state/store';
import { confirm, menu, notice } from '../ui/dialogs';
import { Button, Card, Empty, IconButton, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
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
  const rir = useApp((s) => !!s.library.profile.settings.rir);
  const settings: RowSettings = { unit, lang, effort, rir };
  const [message, setMessage] = useState<Message | null>(null);
  const show = useCallback((text: string) => setMessage({ id: Date.now(), text }), []);
  const hide = useCallback(() => setMessage(null), []);
  const easeIn = shouldEaseIn(library, workout);

  // Nach dem Hinzufügen zur neuen Übung rollen.
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const count = workout.exercises.length;
  const before = useRef(count);
  useEffect(() => {
    const added = count > before.current && before.current > 0;
    before.current = count;
    if (!added) return;
    const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350);
    return () => clearTimeout(timer);
  }, [count]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: Platform.OS === 'ios' ? 0 : insets.top }}>
      <Header workout={workout} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Toast message={message} onDone={hide} />
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xl * 2, gap: space.l, flexGrow: 1 }}>
          {easeIn && workout.exercises.length > 0 && (
            <Card><Text variant="small">{t('easeIn')}</Text></Card>
          )}
          {!workout.exercises.length && <Empty title={t('emptyWorkout')} body={t('emptyWorkoutBody')} />}
          {workout.exercises.map((e, i) => (
            <ExerciseCard
              key={`${e.exId ?? e.customName}`}
              library={library}
              workout={workout}
              index={i}
              settings={settings}
              onMessage={show}
            />
          ))}
          <Button
            label={t('addExercise')}
            icon="plus"
            kind={workout.exercises.length ? 'secondary' : 'primary'}
            onPress={() => router.push('/exercises')}
          />
        </ScrollView>
        <RestBar />
      </KeyboardAvoidingView>
      {Platform.OS === 'ios' && <KeyboardBar />}
    </View>
  );
}

function Header({ workout }: { workout: Workout }) {
  const c = useColors();
  const now = useNow();
  return (
    <View style={[styles.header, { borderBottomColor: c.line }]}>
      <IconButton icon="chevron.down" label={t('close')} color="text" onPress={() => router.back()} />
      <Tap onPress={() => discard()} accessibilityLabel={`${t('more')}: ${t('workout')}`} style={styles.headerTitle}>
        <Text variant="headline" numberOfLines={1}>{workout.templateName ?? t('freeWorkout')}</Text>
        <Text variant="small" color="muted" style={{ fontVariant: ['tabular-nums'] }}>
          {clock((now - workout.startTime) / 1000)}
        </Text>
      </Tap>
      <Tap onPress={() => finish(workout)} style={[styles.finish, { backgroundColor: c.accent }]}>
        <Text variant="headline" color="onAccent">{t('finish')}</Text>
      </Tap>
    </View>
  );
}

function discard() {
  menu(t('workout'), [
    {
      label: t('discard'),
      danger: true,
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

function finish(workout: Workout) {
  inputRegistry.close();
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
  if (!open.uncheckedSets) {
    confirm(t('finishTitle'), open.emptyExercises ? t('finishEmpty') : '', t('finish'), () => save(true));
    return;
  }
  const title = open.uncheckedSets === 1
    ? t('finishUncheckedShortOne')
    : t('finishUncheckedShort', { n: open.uncheckedSets });
  menu(title, [
    { label: t('finishKeep'), onPress: () => save(true) },
    // Ohne einen einzigen abgehakten Satz bliebe nichts übrig.
    ...(open.checkedSets ? [{ label: t('finishDrop'), onPress: () => save(false) }] : []),
  ]);
}

/** Leiste über der Zifferntastatur: weiter zum nächsten Feld oder Satz abhaken. */
function KeyboardBar() {
  const c = useColors();
  return (
    <InputAccessoryView nativeID={ACCESSORY_ID} backgroundColor={c.card}>
      <View style={[styles.keyboardBar, { borderTopColor: c.line }]}>
        <Tap onPress={inputRegistry.close} style={styles.keyboardButton}>
          <Text variant="headline" color="muted">{t('close')}</Text>
        </Tap>
        <View style={{ flex: 1 }} />
        <Tap onPress={inputRegistry.next} style={[styles.keyboardButton, { backgroundColor: c.field }]}>
          <Text variant="headline">{t('next')}</Text>
        </Tap>
        <Tap onPress={inputRegistry.check} style={[styles.keyboardButton, { backgroundColor: c.accent }]}>
          <Text variant="headline" color="onAccent">{t('check')}</Text>
        </Tap>
      </View>
    </InputAccessoryView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s, paddingVertical: space.s, gap: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { flex: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center' },
  finish: { minHeight: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, justifyContent: 'center' },
  keyboardBar: { flexDirection: 'row', alignItems: 'center', gap: space.s, padding: space.s, borderTopWidth: StyleSheet.hairlineWidth },
  keyboardButton: { minHeight: TOUCH, borderRadius: radius.field, paddingHorizontal: space.l, justifyContent: 'center' },
});
