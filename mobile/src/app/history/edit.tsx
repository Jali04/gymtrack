import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { changedEntries, minutesOf } from '../../core/past';
import { openItems } from '../../core/workout';
import { dayText } from '../../features/history';
import { inputRegistry } from '../../features/input-registry';
import { KeyboardBar } from '../../features/KeyboardBar';
import { PastExerciseCard } from '../../features/PastExerciseCard';
import { SetActions, type RowSettings } from '../../features/SetRow';
import { SetScroll } from '../../features/SetScroll';
import { Toast, type Message, type ShowMessage } from '../../features/Toast';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { fullLibrary, getState, langOf, pastActions, showsEffort, unitOf, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { Button, Group, Tap, Text } from '../../ui/kit';
import { NumberRow } from '../../ui/NumberRow';
import { space, TOUCH, useColors } from '../../ui/theme';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';

function cancel() {
  inputRegistry.close();
  if (pastActions.changed()) confirm(t('discardChanges'), '', t('intervalDiscard'), () => router.back(), true, t('keepEditing'));
  else router.back();
}

/** Zum Beispiel, wenn das Beenden vergessen wurde. Ohne lesbare Zahl bleibt es bei der alten Dauer. */
function Duration({ start, onMessage }: { start: number | null; onMessage: ShowMessage }) {
  const [text, setText] = useState(start == null ? '' : String(start));
  const change = (next: string) => {
    setText(next);
    pastActions.setMinutes(next);
  };
  return (
    <Group>
      <NumberRow first title={t('duration')} unit={t('minutesShort')} spokenUnit={t('minutes')} whole value={text} maxLength={4} onChange={change} onBlur={() => {
        const { past } = getState();
        if (!past) return;
        const kept = String(minutesOf(past) ?? '');
        if (text && Number(text) !== Number(kept)) onMessage(t('durationRange'));
        setText(kept);
      }} />
    </Group>
  );
}

export default function EditWorkout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const workout = useApp((s) => s.past);
  const library = useApp(fullLibrary);
  const settings: RowSettings = { unit: useApp(unitOf), lang: useApp(langOf), effort: useApp(showsEffort) };
  const keyboard = useKeyboardHeight();
  const [message, setMessage] = useState<Message | null>(null);
  const show = useCallback<ShowMessage>((text, action) => setMessage({ id: Date.now(), text, action }), []);
  const hide = useCallback(() => setMessage(null), []);
  const left = useRef(false);
  // Nach einem Neustart der App ist nichts mehr offen.
  useEffect(() => {
    if (!workout) router.back();
  }, [workout]);
  if (!workout) return null;

  const leave = (action: () => void, deleted = false) => {
    if (left.current) return;
    left.current = true;
    haptic.success();
    action();
    void syncNow();
    if (deleted) router.dismissTo('/history');
    else router.back();
  };
  const save = () => {
    inputRegistry.close();
    const { past, pastBase } = getState();
    if (!past || !pastBase) return;
    if (!openItems(past).hasData) {
      confirm(t('nothingLeft'), t('nothingLeftBody'), t('deleteWorkout'), () => leave(() => pastActions.remove(workout.id), true), true);
      return;
    }
    const n = openItems({ ...past, exercises: changedEntries(pastBase, past) }).incompleteSets;
    const lost = n === 1 ? t('finishIncompleteOne') : n ? t('finishIncomplete', { n }) : '';
    if (lost && pastActions.changed()) confirm(t('saveAnyway'), lost, t('save'), () => leave(pastActions.save));
    else leave(pastActions.save);
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingBottom: keyboard ?? 0 }}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Tap onPress={cancel} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
              <Text color="accentText">{t('cancel')}</Text>
            </Tap>
          ),
        }}
      />
      <View><Toast message={message} onDone={hide} /></View>
      <SetActions value={pastActions}>
        <SetScroll count={workout.exercises.length}>
          <View style={{ gap: space.xs }}>
            <Text variant="title" accessibilityRole="header">{workout.templateName ?? t('freeWorkout')}</Text>
            <Text color="muted">{dayText(workout)}</Text>
          </View>
          <Duration start={minutesOf(workout)} onMessage={show} />
          {workout.exercises.map((e, i) => (
            <PastExerciseCard key={e.key} library={library} workout={workout} index={i} settings={settings} onMessage={show} />
          ))}
          <Button
            label={t('addExercise')}
            icon="plus"
            kind="secondary"
            onPress={() => router.push({ pathname: '/exercises', params: { for: 'past' } })}
          />
        </SetScroll>
      </SetActions>
      {keyboard == null ? (
        <View style={{ padding: space.l, paddingBottom: insets.bottom + space.m, borderTopWidth: 1, borderTopColor: c.line }}>
          <Button label={t('save')} onPress={save} />
        </View>
      ) : <KeyboardBar />}
    </View>
  );
}
