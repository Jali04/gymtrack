import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, ScrollView, TextInput, View } from 'react-native';

import { findExercise } from '../core/exercises';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { exerciseActions, fullLibrary, getState, pastActions, useApp, workoutActions } from '../state/store';
import { Button, Icon, Text, type IconName } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

/** Zwei Notizen, die leicht zu verwechseln sind: eine nur für dieses Training, eine für jedes Mal. */
export default function NoteScreen() {
  const params = useLocalSearchParams<{ index: string; for?: string }>();
  const index = Number(params.index);
  // Für das laufende Training oder für ein gespeichertes, das gerade bearbeitet wird.
  const past = params.for === 'past';
  const note = useApp((s) => (past ? s.past : s.current)?.exercises[index]?.note ?? '');
  // Beim Bearbeiten eines alten Trainings geht es nur um diesen Tag. Freie Übungen gibt es nur heute.
  const [exercise] = useState(() => {
    const { current } = getState();
    const entry = past ? undefined : current?.exercises[index];
    return entry && !entry.isCustom ? findExercise(fullLibrary(getState()), entry.exId) : undefined;
  });
  const always = useRef(exercise?.notes ?? '');
  const kept = useRef(exercise?.notes ?? '');
  const keep = useCallback(() => {
    if (!exercise || always.current === kept.current) return;
    kept.current = always.current;
    exerciseActions.setNotes(exercise.id, always.current);
    void syncNow();
  }, [exercise]);
  // Gespeichert wird beim Verlassen des Feldes, der App und des Blattes, auch wenn man es herunterwischt.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state !== 'active' && keep());
    return () => {
      sub.remove();
      keep();
    };
  }, [keep]);
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Field
        icon="pencil"
        title={t(past ? 'noteThatDay' : 'noteToday')}
        hint={t('noteTodayHint')}
        value={note}
        autoFocus
        maxLength={500}
        onChange={(text) => (past ? pastActions : workoutActions).setNote(index, text)}
      />
      {exercise && (
        <Field
          icon="pin.fill"
          title={t('noteAlways')}
          hint={t('noteAlwaysHint')}
          value={exercise.notes ?? ''}
          maxLength={1000}
          onBlur={keep}
          onChange={(text) => {
            always.current = text;
          }}
        />
      )}
      <Button label={t('save')} onPress={() => router.back()} />
    </ScrollView>
  );
}

function Field({ icon, title, hint, value, autoFocus, maxLength, onChange, onBlur }: {
  icon: IconName; title: string; hint: string; value: string; autoFocus?: boolean; maxLength?: number; onChange: (text: string) => void; onBlur?: () => void;
}) {
  const c = useColors();
  return (
    <View style={{ gap: space.s }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <Icon name={icon} size={15} color="accentText" />
        <Text variant="headline" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
      </View>
      <TextInput
        defaultValue={value}
        onChangeText={onChange}
        onBlur={onBlur}
        placeholder={hint}
        accessibilityLabel={title}
        placeholderTextColor={c.muted}
        multiline
        autoFocus={autoFocus}
        maxLength={maxLength}
        style={{ minHeight: 76, backgroundColor: c.field, color: c.text, borderRadius: radius.field, padding: space.m, fontSize: 17, textAlignVertical: 'top' }}
      />
    </View>
  );
}
