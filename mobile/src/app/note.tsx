import { router, useLocalSearchParams } from 'expo-router';
import { TextInput, View } from 'react-native';

import { t } from '../lib/i18n';
import { useApp, workoutActions } from '../state/store';
import { Button } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

export default function NoteScreen() {
  const c = useColors();
  const index = Number(useLocalSearchParams<{ index: string }>().index);
  const note = useApp((s) => s.current?.exercises[index]?.note ?? '');
  return (
    <View style={{ padding: space.l, gap: space.l }}>
      <TextInput
        defaultValue={note}
        onChangeText={(text) => workoutActions.setNote(index, text)}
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
