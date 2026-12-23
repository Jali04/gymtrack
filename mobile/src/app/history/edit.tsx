import { router, Stack } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openItems } from '../../core/workout';
import { dayText } from '../../features/history';
import { inputRegistry } from '../../features/input-registry';
import { KeyboardBar } from '../../features/KeyboardBar';
import { PastExerciseCard } from '../../features/PastExerciseCard';
import { SetActions, type RowSettings } from '../../features/SetRow';
import { SetScroll } from '../../features/SetScroll';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { fullLibrary, getState, langOf, pastActions, showsEffort, unitOf, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { Button, Tap, Text } from '../../ui/kit';
import { space, TOUCH, useColors } from '../../ui/theme';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';

function cancel() {
  inputRegistry.close();
  if (pastActions.changed()) confirm(t('discardChanges'), '', t('intervalDiscard'), () => router.back(), true, t('keepEditing'));
  else router.back();
}

export default function EditWorkout() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const workout = useApp((s) => s.past);
  const library = useApp(fullLibrary);
  const settings: RowSettings = { unit: useApp(unitOf), lang: useApp(langOf), effort: useApp(showsEffort) };
  const keyboard = useKeyboardHeight();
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
    const open = openItems(getState().past ?? workout);
    if (!open.hasData) {
      confirm(t('nothingLeft'), t('nothingLeftBody'), t('deleteWorkout'), () => leave(() => pastActions.remove(workout.id), true), true);
      return;
    }
    const lost = open.incompleteSets === 1 ? t('finishIncompleteOne') : open.incompleteSets ? t('finishIncomplete', { n: open.incompleteSets }) : '';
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
      <SetActions value={pastActions}>
        <SetScroll count={workout.exercises.length}>
          <View style={{ gap: space.xs }}>
            <Text variant="title" accessibilityRole="header">{workout.templateName ?? t('freeWorkout')}</Text>
            <Text color="muted">{dayText(workout)}</Text>
          </View>
          {workout.exercises.map((e, i) => (
            <PastExerciseCard key={e.key} library={library} workout={workout} index={i} settings={settings} />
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
