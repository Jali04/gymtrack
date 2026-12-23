import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { same } from '../../core/edits';
import { fixedDomain, formOf, isTrained, newForm, usesMuscles, type ExerciseForm } from '../../core/exercise-edit';
import { findExercise, fold, isArchived } from '../../core/exercises';
import { MUSCLE_GROUPS } from '../../core/muscle-data';
import { cycleMuscle, detectedMuscles, groupShares } from '../../core/muscles';
import { EX_TYPES } from '../../core/types';
import { muscleName, musclesText, TYPE_TEXT } from '../../features/exercise-text';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { exerciseActions, fullLibrary, pickCreated, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { confirm } from '../../ui/dialogs';
import { Button, Card, Icon, Tap, Text } from '../../ui/kit';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';
import { radius, space, TOUCH, useColors } from '../../ui/theme';

/** Übung anlegen oder ändern. Mit `pick` wartet die Auswahl darunter auf die neue Übung. */
export default function EditExercise() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const params = useLocalSearchParams<{ id?: string; name?: string; area?: string; pick?: string }>();
  const library = useApp(fullLibrary);
  const current = useApp((s) => s.current);
  const exercise = findExercise(library, params.id);
  // Stand beim Öffnen: Gespeichert wird nur, was sich seitdem geändert hat.
  const [before] = useState(() => (exercise ? formOf(library, exercise) : newForm(params.name, params.area === 'mobility' ? 'mobility' : 'gym')));
  const [form, setForm] = useState(before);
  const [openMuscles, setOpenMuscles] = useState(false);
  const [openMore, setOpenMore] = useState(false);
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);
  const saved = useRef(false);

  const edit = (patch: Partial<ExerciseForm>) => setForm((f) => ({ ...f, ...patch }));
  const isNew = !params.id;
  const archived = !!exercise && isArchived(library, exercise.id);
  const trained = !!exercise && isTrained(library, current, exercise.id);
  const detected = detectedMuscles(library, { name: form.name, category: exercise?.category ?? '' });
  const muscles = form.muscles ?? detected;
  const shares = groupShares(library, muscles);
  const setMuscles = (next: ExerciseForm['muscles']) => edit({ muscles: next && Object.keys(next).length ? next : null });

  const leave = (action: () => void) => {
    // Doppelt getippt, während das Blatt zugeht: nur einmal.
    if (saved.current) return;
    saved.current = true;
    action();
    void syncNow();
    router.back();
  };
  const cancel = () => {
    if (saved.current) return;
    if (!same(form, before)) confirm(t('discardChanges'), '', t('discard'), () => router.back(), true, t('keepEditing'));
    else router.back();
  };
  const save = () => {
    const name = form.name.trim();
    if (!name) {
      nameField.current?.focus();
      return;
    }
    const write = () => leave(() => {
      haptic.success();
      const id = exerciseActions.save(exercise?.id ?? null, before, form);
      if (params.pick) pickCreated(id);
    });
    const twin = name === before.name && !isNew ? undefined
      : library.exercises.find((x) => x.id !== exercise?.id && fold(x.name) === fold(name));
    if (twin) confirm(t('nameTaken', { name: twin.name }), isArchived(library, twin.id) ? t('nameTakenArchive') : '', t('saveAnyway'), write);
    else if (trained && form.type !== before.type) confirm(t('newTypeTitle'), t('newTypeBody', { name: before.name }), t('newTypeConfirm'), write);
    else write();
  };
  const remove = () =>
    confirm(t('deleteTemplateTitle', { name: before.name }), t('deleteExerciseBody'), t('deleteIt'), () => leave(() => exerciseActions.remove(exercise!.id)), true);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: t(isNew ? 'newExercise' : 'exercise'),
          headerLeft: () => <Tap onPress={cancel} style={styles.cancel}><Text color="accentText">{t('cancel')}</Text></Tap>,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: space.l, gap: space.xl }}>
        {archived && (
          <Card>
            <Text color="muted">{t('archivedBody')}</Text>
            <Button label={t('unarchive')} kind="secondary" onPress={() => leave(() => exerciseActions.setArchived(exercise!.id, false))} />
          </Card>
        )}
        <TextInput
          ref={nameField}
          defaultValue={form.name}
          onChangeText={(name) => edit({ name })}
          placeholder={t('exerciseName')}
          accessibilityLabel={t('exerciseName')}
          placeholderTextColor={c.muted}
          autoFocus={isNew && !form.name}
          maxLength={80}
          returnKeyType="done"
          style={[styles.name, { backgroundColor: c.field, color: c.text }]}
        />
        <View style={{ gap: space.s }}>
          <Text variant="label" color="muted" accessibilityRole="header">{t('exerciseType')}</Text>
          <Chips>
            {EX_TYPES.map((type) => (
              <Chip key={type} label={t(TYPE_TEXT[type].name)} on={form.type === type} mark="✓" onPress={() => edit({ type })} />
            ))}
          </Chips>
          <Text variant="small" color="muted">{t(TYPE_TEXT[form.type].hint)}</Text>
        </View>

        {usesMuscles(form.type) && (
          <Fold
            title={t('muscles')}
            detail={[musclesText(shares) || t('musclesNone'), !form.muscles && Object.keys(shares).length ? t('musclesDetected') : ''].filter(Boolean).join('\n')}
            open={openMuscles}
            onToggle={() => setOpenMuscles(!openMuscles)}>
            <Text variant="small" color="muted">{t('musclesHint')}</Text>
            <Chips>
              {MUSCLE_GROUPS.map((g) => {
                const share = shares[g.id] ?? 0;
                const role = share >= 1 ? t('muscleMain') : share ? t('muscleMinor') : t('muscleOff');
                return (
                  <Chip
                    key={g.id}
                    label={muscleName(g)}
                    spoken={`${muscleName(g)}, ${role}`}
                    on={share > 0}
                    mark={share >= 1 ? '✓' : '½'}
                    onPress={() => setMuscles(cycleMuscle(library, muscles, g.id))}
                  />
                );
              })}
            </Chips>
            {form.muscles && <Button label={t('musclesReset')} kind="plain" onPress={() => setMuscles(null)} />}
          </Fold>
        )}

        <Fold title={t('more')} detail={t('moreExercise')} open={openMore} onToggle={() => setOpenMore(!openMore)}>
          <TextInput
            defaultValue={form.notes}
            onChangeText={(notes) => edit({ notes })}
            placeholder={t('exerciseNotes')}
            accessibilityLabel={t('exerciseNotes')}
            placeholderTextColor={c.muted}
            multiline
            maxLength={1000}
            style={[styles.notes, { backgroundColor: c.field, color: c.text }]}
          />
          {form.type === 'strength' && (
            <View style={styles.line}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text>{t('bodyweight')}</Text>
                <Text variant="small" color="muted">{t('bodyweightHint')}</Text>
              </View>
              <Switch
                value={form.bodyweight}
                onValueChange={(bodyweight) => edit({ bodyweight })}
                accessibilityLabel={t('bodyweight')}
                trackColor={{ true: c.accentText }}
              />
            </View>
          )}
          {!fixedDomain(form.type) && (
            <View style={{ gap: space.s }}>
              <Text>{t('area')}</Text>
              <Chips>
                <Chip label={t('areaGym')} on={form.domain === 'gym'} mark="✓" onPress={() => edit({ domain: 'gym' })} />
                <Chip label={t('areaMobility')} on={form.domain === 'mobility'} mark="✓" onPress={() => edit({ domain: 'mobility' })} />
              </Chips>
            </View>
          )}
          {exercise && !archived && (
            <View>
              <Button label={t('archive')} kind="secondary" onPress={() => leave(() => exerciseActions.setArchived(exercise.id, true))} />
              <Text variant="small" color="muted" style={{ marginTop: space.s }}>{t('archiveBody')}</Text>
            </View>
          )}
          {exercise && !trained && <Button label={t('deleteExercise')} kind="danger" onPress={remove} />}
        </Fold>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!form.name.trim()} onPress={save} />
      </View>
    </View>
  );
}

/** Aufklappbarer Abschnitt, damit das Formular kurz bleibt. */
function Fold({ title, detail, open, onToggle, children }: PropsWithChildren<{ title: string; detail: string; open: boolean; onToggle: () => void }>) {
  return (
    <Card>
      <Tap onPress={onToggle} accessibilityState={{ expanded: open }} style={styles.line}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{title}</Text>
          {!!detail && <Text variant="small" color="muted">{detail}</Text>}
        </View>
        <Icon name={open ? 'chevron.up' : 'chevron.down'} size={14} color="muted" />
      </Tap>
      {open && children}
    </Card>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  name: { minHeight: 52, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 20, fontWeight: '700' },
  notes: { minHeight: 88, borderRadius: radius.field, borderCurve: 'continuous', padding: space.m, fontSize: 17, textAlignVertical: 'top' },
  line: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.m },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
