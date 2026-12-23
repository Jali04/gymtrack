import { router, useLocalSearchParams } from 'expo-router';
import { TextInput, View } from 'react-native';

import { t } from '../lib/i18n';
import { pastActions, useApp, workoutActions } from '../state/store';
import { Button } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

export default function NoteScreen() {
  const c = useColors();
  const params = useLocalSearchParams<{ index: string; for?: string }>();
  const index = Number(params.index);
  // Für das laufende Training oder für ein gespeichertes, das gerade bearbeitet wird.
  const past = params.for === 'past';
  const note = useApp((s) => (past ? s.past : s.current)?.exercises[index]?.note ?? '');
  return (
    <View style={{ padding: space.l, gap: space.l }}>
      <TextInput
        defaultValue={note}
        onChangeText={(text) => (past ? pastActions : workoutActions).setNote(index, text)}
        placeholder={t('notePlaceholder')}
        accessibilityLabel={t('notePlaceholder')}
        placeholderTextColor={c.muted}
        multiline
        autoFocus
        maxLength={500}
        style={{ minHeight: 110, backgroundColor: c.field, color: c.text, borderRadius: radius.field, padding: space.m, fontSize: 17, textAlignVertical: 'top' }}
      />
      <Button label={t('noteDone')} onPress={() => router.back()} />
    </View>
  );
}
