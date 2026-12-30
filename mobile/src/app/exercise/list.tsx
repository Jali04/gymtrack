import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findExercises, isRunExercise, type Area } from '../../core/exercises';
import type { Exercise } from '../../core/types';
import { exerciseText } from '../../features/exercise-text';
import { exerciseIcon } from '../../features/icons';
import { useRegion } from '../../features/RegionFilter';
import { exerciseName, getLang, t } from '../../lib/i18n';
import { movement } from '../../lib/movement';
import { fullLibrary, useApp } from '../../state/store';
import { AreaFilter } from '../../ui/AreaFilter';
import { Button, IconButton, Row, Text } from '../../ui/kit';
import { SearchField } from '../../ui/SearchField';
import { space, useColors } from '../../ui/theme';

/** Alle Übungen zum Nachsehen und Bearbeiten, das Archiv steht am Ende. */
export default function ExerciseList() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const [query, setQuery] = useState('');
  const [area, setArea] = useState<Area>('all');
  const [archive, setArchive] = useState(false);
  const { region, setRegion, inRegion, filter } = useRegion(library, area, true);

  const active = findExercises(library, query, area, false, getLang()).filter(inRegion);
  const archived = findExercises(library, query, area, true, getLang()).filter(inRegion);
  // Wer sucht oder filtert, soll auch Archiviertes finden.
  const open = archive || ((!!query.trim() || !!region) && !active.length);
  // Ohne Filter gesucht: Sonst sieht es aus, als gäbe es die Übung nicht.
  const elsewhere = (area !== 'all' || region) && !active.length && !archived.length 
    && [false, true].some((old) => findExercises(library, query, 'all', old).length > 0);
  const gps = (ex: Exercise) => !!movement && isRunExercise(library, ex);
  const create = () => {
    // Sonst fehlt die neue Übung danach in der gefilterten Liste.
    setRegion(null);
    router.push({ pathname: '/exercise/edit', params: { area, name: active.length ? '' : query.trim() } });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerRight: () => <IconButton icon="plus" label={t('newExercise')} color="accentText" onPress={create} /> }} />
      <SearchField value={query} onChange={setQuery} label={t('searchExercise')} />
      <AreaFilter value={area} onChange={setArea} style={{ marginHorizontal: space.l, marginBottom: space.s }} />
      {filter}
      <FlatList
        data={open ? [...active, ...archived] : active}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
        renderItem={({ item, index }) => (
          <Row
            first={index === 0}
            icon={exerciseIcon(library, item)}
            title={exerciseName(item.name)}
            detail={[index >= active.length && t('archived'), exerciseText(library, item), gps(item) && t('runRecord')].filter(Boolean).join(' · ')}
            detailIcon={gps(item) ? 'location.fill' : undefined}
            onPress={() => router.push({ pathname: '/exercise/edit', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          <View style={{ padding: space.l, gap: space.m }}>
            <Text color="muted">{t('noMatch')}</Text>
            {elsewhere && <Button label={t('showAll')} kind="secondary" onPress={() => { setArea('all'); setRegion(null); }} />}
            <Button label={t('newExercise')} kind="secondary" onPress={create} />
          </View>
        }
        ListFooterComponent={
          archived.length && !open
            ? <Row icon="archivebox.fill" title={t('showArchive', { n: archived.length })} onPress={() => setArchive(true)} />
            : undefined
        }
      />
    </View>
  );
}
