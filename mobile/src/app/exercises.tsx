import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pickerExercises, type Area } from '../core/exercises';
import type { WorkoutEntry } from '../core/types';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { draftActions, fullLibrary, useApp, workoutActions } from '../state/store';
import { AreaFilter } from '../ui/AreaFilter';
import { Button, Icon, Row, Text } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

/** Mehrere Übungen auf einmal auswählen, häufig benutzte stehen oben. */
export default function ExercisesScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const current = useApp((s) => s.current);
  // Dieselbe Auswahl fürs laufende Training und für eine Vorlage.
  const forTemplate = useLocalSearchParams<{ for?: string }>().for === 'template';
  const draft = useApp((s) => s.draft);
  const [query, setQuery] = useState('');
  const [area, setArea] = useState<Area>('all');
  const [picked, setPicked] = useState<string[]>([]);

  const list = pickerExercises(library, query, area);
  // Ohne Filter gesucht: Sonst sieht es aus, als gäbe es die Übung nicht.
  const elsewhere = area !== 'all' && !list.length && pickerExercises(library, query).length > 0;
  const inWorkout = new Set(forTemplate ? draft?.exerciseIds : current?.exercises.map((e) => e.exId));
  const free = query.trim();
  const freeTaken = current?.exercises.some((e) => e.isCustom && e.customName === free);

  const added = useRef(false);
  const add = (entries: WorkoutEntry[]) => {
    // Doppelt getippt, während das Blatt zugeht: nur einmal hinzufügen.
    if (added.current) return;
    added.current = true;
    haptic.press();
    if (forTemplate) draftActions.addExercises(entries.flatMap((e) => e.exId ?? []));
    else workoutActions.addExercises(entries);
    router.back();
  };
  const toggle = (id: string) => {
    // Sonst liegt der Knopf zum Hinzufügen hinter der Tastatur.
    Keyboard.dismiss();
    haptic.tap();
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('searchExercise')}
        accessibilityLabel={t('searchExercise')}
        placeholderTextColor={c.muted}
        autoCorrect={false}
        clearButtonMode="while-editing"
        returnKeyType="search"
        style={[styles.search, { backgroundColor: c.field, color: c.text }]}
      />
      <AreaFilter value={area} onChange={setArea} style={{ marginHorizontal: space.l, marginBottom: space.s }} />
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        renderItem={({ item, index }) => {
          const taken = inWorkout.has(item.id);
          const on = picked.includes(item.id);
          return (
            <Row
              first={index === 0}
              title={item.name}
              detail={taken ? t('alreadyIn') : undefined}
              onPress={taken ? undefined : () => toggle(item.id)}
              selected={on}
              right={
                <View style={[styles.mark, on || taken ? { backgroundColor: on ? c.accent : c.field } : { borderWidth: 2, borderColor: c.muted }]}>
                  {(on || taken) && <Icon name="checkmark" size={13} color={on ? 'onAccent' : 'muted'} />}
                </View>
              }
            />
          );
        }}
        ListEmptyComponent={
          <View style={{ padding: space.l, gap: space.s }}>
            <Text color="muted">{t('noMatch')}</Text>
            {elsewhere && <Button label={t('showAll')} kind="secondary" onPress={() => setArea('all')} />}
          </View>
        }
        ListFooterComponent={
          !forTemplate && free && !freeTaken && !pickerExercises(library, query).some((e) => e.name.toLowerCase() === free.toLowerCase()) ? (
            <Row
              title={t('addAsFree', { name: free })}
              onPress={() => add([
                area === 'mobility'
                  // Kategorie: Ältere Versionen der Web-App erkennen den Typ nur daran.
                  ? { isCustom: true, customName: free, customCategory: 'Dehnen', exType: 'stretch', sets: [] }
                  : { isCustom: true, customName: free, exType: 'strength', sets: [] },
              ])}
              right={<Icon name="plus" size={15} color="accentText" />}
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
  search: { height: 46, margin: space.l, marginTop: space.s, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17 },
  mark: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
