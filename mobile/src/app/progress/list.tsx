import { useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findExercise, fold } from '../../core/exercises';
import { curves } from '../../core/progress';
import { ExerciseLine } from '../../features/ExerciseLine';
import { t } from '../../lib/i18n';
import { fullLibrary, useApp } from '../../state/store';
import { Text } from '../../ui/kit';
import { SearchField } from '../../ui/SearchField';
import { space, useColors } from '../../ui/theme';

/** Kurven aller Übungen, zuletzt trainierte zuerst. Archivierte sind hier dabei. */
export default function ProgressList() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const [query, setQuery] = useState('');
  const all = useMemo(() => curves(library), [library]);
  const shown = all.filter((x) => fold(findExercise(library, x.exId)?.name ?? '').includes(fold(query)) && findExercise(library, x.exId));
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <SearchField value={query} onChange={setQuery} label={t('searchExercise')} />
      <FlatList
        data={shown}
        keyExtractor={(x) => x.exId}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
        renderItem={({ item, index }) => <ExerciseLine library={library} curve={item} first={index === 0} />}
        ListEmptyComponent={<Text color="muted" style={{ padding: space.l }}>{t('noMatch')}</Text>}
      />
    </View>
  );
}
