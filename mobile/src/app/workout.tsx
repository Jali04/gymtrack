import { useKeepAwake } from 'expo-keep-awake';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { InputAccessoryView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clock } from '../core/format';
import { remainingSec } from '../core/rest';
import type { Workout } from '../core/types';
import { easeInHint, openItems } from '../core/workout';
import { checkSet } from '../features/check-set';
import { ExerciseCard } from '../features/ExerciseCard';
import { ACCESSORY_ID, inputRegistry } from '../features/input-registry';
import { RestBar } from '../features/RestBar';
import { RevealContext, type RowSettings } from '../features/SetRow';
import { Toast, type Message, type ShowMessage } from '../features/Toast';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { fullLibrary, getState, langOf, showsEffort, unitOf, useApp, workoutActions } from '../state/store';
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
  const settings: RowSettings = { unit, lang, effort };
  const [message, setMessage] = useState<Message | null>(null);
  const show = useCallback<ShowMessage>((text, action) => setMessage({ id: Date.now(), text, action }), []);
  const hide = useCallback(() => setMessage(null), []);
  const easeIn = easeInHint(library, workout);

  // Nach dem Hinzufügen zur neuen Übung rollen.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const area = useRef<ComponentRef<typeof View>>(null);
  const offset = useRef(0);
  const reduceMotion = useReducedMotion();
  const reveal = useCallback((view: ComponentRef<typeof View>) => {
    view.measureInWindow((_x, y, _w, height) =>
      area.current?.measureInWindow((_ax, top, _aw, visible) => {
        const hidden = y + height + space.m - (top + visible);
        if (hidden > 0) scroll.current?.scrollTo({ y: offset.current + hidden, animated: !reduceMotion });
      }),
    );
  }, [reduceMotion]);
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
      <View style={{ flex: 1 }}>
        <Toast message={message} onDone={hide} />
        <RevealContext value={reveal}>
          <View ref={area} collapsable={false} style={{ flex: 1 }}>
            <ScrollView
              ref={scroll}
              onScroll={(e) => {
                offset.current = e.nativeEvent.contentOffset.y;
              }}
              scrollEventThrottle={32}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              automaticallyAdjustKeyboardInsets
              contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xl * 2, gap: space.l, flexGrow: 1 }}>
              {easeIn && workout.exercises.length > 0 && (
                <Card><Text variant="small">{t(easeIn === 'sick' ? 'easeInSick' : 'easeIn')}</Text></Card>
              )}
              {!workout.exercises.length && <Empty title={t('emptyWorkout')} body={t('emptyWorkoutBody')} />}
              {workout.exercises.map((e, i) => (
                <ExerciseCard
                  key={e.key ?? i}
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
                onPress={addExercise}
              />
            </ScrollView>
          </View>
        </RevealContext>
        <RestBar />
      </View>
      {Platform.OS === 'ios' && <KeyboardBar onMessage={show} />}
    </View>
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

/** Leiste über der Zifferntastatur: weiter zum nächsten Feld oder Satz abhaken. */
function KeyboardBar({ onMessage }: { onMessage: ShowMessage }) {
  const c = useColors();
  const now = useNow();
  // Die Pausenleiste liegt unter der Tastatur, die Zeit soll man trotzdem sehen.
  const rest = useApp((s) => s.rest);
  return (
    <InputAccessoryView nativeID={ACCESSORY_ID} backgroundColor={c.card}>
      <View style={[styles.keyboardBar, { borderTopColor: c.line }]}>
        <Tap onPress={inputRegistry.close} style={styles.keyboardButton}>
          <Text variant="headline" color="muted">{t('close')}</Text>
        </Tap>
        <Text variant="headline" color="muted" maxFontSizeMultiplier={1.2} style={styles.keyboardRest}>
          {rest && remainingSec(rest, now) > 0 ? clock(remainingSec(rest, now)) : ''}
        </Text>
        <Tap onPress={inputRegistry.next} style={[styles.keyboardButton, { backgroundColor: c.field }]}>
          <Text variant="headline">{t('next')}</Text>
        </Tap>
        <Tap onPress={() => inputRegistry.check((entry, index) => checkSet(entry, index, onMessage))} style={[styles.keyboardButton, { backgroundColor: c.accent }]}>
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
  keyboardRest: { flex: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  keyboardButton: { minHeight: TOUCH, borderRadius: radius.field, paddingHorizontal: space.l, justifyContent: 'center' },
});
