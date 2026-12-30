import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { similarExercises } from '../core/arrange';
import { entryName, findExercise, findExercises, fold, isRunExercise, type Area } from '../core/exercises';
import type { WorkoutEntry } from '../core/types';
import { setHasData } from '../core/workout';
import { exerciseIcon } from '../features/icons';
import { useRegion } from '../features/RegionFilter';
import { haptic } from '../lib/haptics';
import { exerciseName, getLang, t } from '../lib/i18n';
import { movement } from '../lib/movement';
import { draftActions, fullLibrary, isReady, pastActions, pickCreated, useApp, workoutActions } from '../state/store';
import { AreaFilter } from '../ui/AreaFilter';
import { Button, Icon, Row, Text } from '../ui/kit';
import { SearchField } from '../ui/SearchField';
import { space, useColors } from '../ui/theme';

/** Mehrere Übungen auf einmal auswählen, häufig benutzte stehen oben. */
export default function ExercisesScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  // Dieselbe Auswahl fürs laufende Training, für ein gespeichertes und für eine Vorlage.
  const params = useLocalSearchParams<{ for?: string; key?: string }>();
  const target = params.for;
  const forTemplate = target === 'template';
  const workout = useApp((s) => (target === 'past' ? s.past : s.current));
  const draft = useApp((s) => s.draft);
  const ready = useApp(isReady);
  const [query, setQuery] = useState('');
  const [area, setArea] = useState<Area>('all');
  const { region, setRegion, inRegion, filter } = useRegion(library, area);
  const [picked, setPicked] = useState<string[]>([]);

  const inWorkout = new Set(forTemplate ? draft?.exerciseIds : workout?.exercises.map((e) => e.exId));

  // Zurück vom Formular: Die neue Übung ist gleich ausgewählt.
  const created = useApp((s) => s.created);
  useEffect(() => {
    if (!created) return;
    pickCreated(null);
    setQuery('');
    setArea('all');
    setRegion(null);
    // Aus dem Archiv geholt kann sie schon dabei sein.
    if (inWorkout.has(created)) return;
    if (target === 'swap') add([{ exId: created, sets: [] }]);
    else setPicked((p) => (p.includes(created) ? p : [...p, created]));
  }, [created]);

  // Tauschen: Ein Tipp genügt, und Übungen für dieselben Muskeln stehen oben.
  const swapped = target === 'swap' ? workout?.exercises.find((e) => e.key === params.key) : undefined;
  const swappedExercise = findExercise(library, swapped?.exId);
  const similar = swappedExercise && !query.trim() && area === 'all' && !region
    ? similarExercises(library, swappedExercise).filter((e) => !inWorkout.has(e.id)) : [];
  const list = [...similar, ...findExercises(library, query, area, false, getLang()).filter((e) => inRegion(e) && !similar.includes(e))];
  // Ohne Filter gesucht: Sonst sieht es aus, als gäbe es die Übung nicht.
  const elsewhere = (area !== 'all' || region) && !list.length && findExercises(library, query).length > 0;
  const free = query.trim();
  const freeTaken = workout?.exercises.some((e) => e.isCustom && e.customName === free);

  const exact = findExercises(library, query).some((e) => [e.name, exerciseName(e.name)].some((name) => fold(name) === fold(free)));
  const canCreate = ready && !exact;
  const create = () => {
    Keyboard.dismiss();
    router.push({ pathname: '/exercise/edit', params: { name: free, area, pick: '1' } });
  };

  const added = useRef(false);
  const add = (entries: WorkoutEntry[]) => {
    // Doppelt getippt, während das Blatt zugeht: nur einmal hinzufügen.
    if (added.current) return;
    added.current = true;
    haptic.press();
    if (forTemplate) draftActions.addExercises(entries.flatMap((e) => e.exId ?? []));
    else if (target === 'swap') workoutActions.swapExercise(params.key!, entries[0]);
    else (target === 'past' ? pastActions : workoutActions).addExercises(entries);
    router.back();
  };
  const toggle = (id: string) => {
    // Sonst liegt der Knopf zum Hinzufügen hinter der Tastatur.
    Keyboard.dismiss();
    if (target === 'swap') return add([{ exId: id, sets: [] }]);
    haptic.tap();
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {target === 'swap' && <Stack.Screen options={{ title: t('swapExercise') }} />}
      <SearchField value={query} onChange={setQuery} label={t('searchExercise')} />
      <AreaFilter value={area} onChange={setArea} style={{ marginHorizontal: space.l, marginBottom: space.s }} />
      {filter}
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        ListHeaderComponent={
          <>
            {swapped && (
              <Text variant="small" color="muted" style={{ paddingHorizontal: space.l, paddingBottom: space.s }}>
                {`${t(swapped.sets.some(setHasData) ? 'swapKeeps' : 'swapFor', { name: exerciseName(entryName(library, swapped)) })}${similar.length ? ` ${t('swapSimilar')}` : ''}`}
              </Text>
            )}
            {/* Immer oben: Sonst merkt niemand, dass sich eine fehlende Übung hier anlegen lässt. */}
            {canCreate && (
              <Row
                first
                icon="plus"
                title={free ? t('createNamed', { name: free }) : t('createExercise')}
                detail={t(free && !list.length && !elsewhere ? 'createNoMatch' : 'createHint')}
                onPress={create}
              />
            )}
          </>
        }
        renderItem={({ item, index }) => {
          const taken = inWorkout.has(item.id);
          const on = picked.includes(item.id);
          const gps = !!movement && isRunExercise(library, item);
          return (
            <Row
              first={index === 0 && !canCreate}
              icon={exerciseIcon(library, item)}
              quiet
              title={exerciseName(item.name)}
              detail={taken ? t('alreadyIn') : similar.includes(item) ? t('sameMuscles') : gps ? t('runRecord') : undefined}
              detailIcon={gps && !taken && !similar.includes(item) ? 'location.fill' : undefined}
              onPress={taken ? undefined : () => toggle(item.id)}
              selected={on}
              right={target === 'swap' && !taken ? false : (
                <View style={[styles.mark, on || taken ? { backgroundColor: on ? c.accent : c.field } : { borderWidth: 2, borderColor: c.muted }]}>
                  {(on || taken) && <Icon name="checkmark" size={13} color={on ? 'onAccent' : 'muted'} />}
                </View>
              )}
            />
          );
        }}
        ListEmptyComponent={
          canCreate && !elsewhere && free ? undefined : (
            <View style={{ padding: space.l, gap: space.s }}>
              <Text color="muted">{t('noMatch')}</Text>
              {elsewhere && <Button label={t('showAll')} kind="secondary" onPress={() => { setArea('all'); setRegion(null); }} />}
            </View>
          )
        }
        ListFooterComponent={
          free && !exact && !forTemplate && !freeTaken ? (
            <Row
              icon="plus"
              quiet
              title={t('addAsFree', { name: free })}
              onPress={() => add([
                area === 'mobility'
                  // Kategorie: Ältere Versionen der Web-App erkennen den Typ nur daran.
                  ? { isCustom: true, customName: free, customCategory: 'Dehnen', exType: 'stretch', sets: [] }
                  : { isCustom: true, customName: free, exType: 'strength', sets: [] },
              ])}
              right={false}
            />
          ) : undefined
        }
      />
      {picked.length > 0 && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.m, backgroundColor: c.bg, borderTopColor: c.line }]}>
          <Button label={t('addCount', { n: picked.length })} onPress={() => add(picked.map((exId) => ({ exId, sets: [] })))} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
