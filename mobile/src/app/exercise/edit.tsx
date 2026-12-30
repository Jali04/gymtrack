import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { same } from '../../core/edits';
import { fixedDomain, formOf, isTrained, newForm, usesMachine, usesMuscles, usesSides, withMachine, withName, withType, type ExerciseForm } from '../../core/exercise-edit';
import { findExercise, fold, isArchived, RUN_NAMES } from '../../core/exercises';
import { MUSCLE_GROUPS } from '../../core/muscle-data';
import { cycleMuscle, cycleSingle, detectedMuscles, groupShares, singleMuscles } from '../../core/muscles';
import { EX_TYPES, MACHINES } from '../../core/types';
import { MACHINE_TEXT, muscleName, musclesText, TYPE_TEXT } from '../../features/exercise-text';
import { TYPE_ICON } from '../../features/icons';
import { haptic } from '../../lib/haptics';
import { exerciseName, t } from '../../lib/i18n';
import { movement } from '../../lib/movement';
import { syncNow } from '../../state/account';
import { exerciseActions, fullLibrary, isReady, keepsType, pickCreated, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { confirm, menu } from '../../ui/dialogs';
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
  const ready = useApp(isReady);
  const exercise = findExercise(library, params.id);
  // Stand beim Öffnen: Gespeichert wird nur, was sich seitdem geändert hat.
  const [before] = useState(() => (exercise ? formOf(library, exercise) : newForm(params.name, params.area === 'mobility' ? 'mobility' : 'gym')));
  const [form, setForm] = useState(before);
  const [openMuscles, setOpenMuscles] = useState(false);
  const [openHow, setOpenHow] = useState(false);
  const [openMore, setOpenMore] = useState(false);
  const [openSingles, setOpenSingles] = useState(false);
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);
  const saved = useRef(false);
  // Zwischen zwei Dialogen ist das Formular kurz zu sehen, soll aber nichts annehmen.
  const between = useRef(false);
  const [chosenArea, setChosenArea] = useState<ExerciseForm['domain'] | null>(null);
  const chooseArea = (domain: ExerciseForm['domain']) => {
    setChosenArea(domain);
    edit({ domain });
  };

  const edit = (patch: Partial<ExerciseForm>) => setForm((f) => ({ ...f, ...patch }));
  const isNew = !params.id;
  const archived = !!exercise && isArchived(library, exercise.id);
  const trained = !!exercise && isTrained(library, current, exercise.id);
  const replaced = useApp((s) => !!exercise && keepsType(s, exercise.id));
  const detected = detectedMuscles(library, { name: form.name, category: exercise?.category ?? '' });
  const muscles = form.muscles ?? detected;
  const shares = groupShares(library, muscles);
  // Anteil der ganzen Gruppe, bevor ein Einzelmuskel sie ersetzt hat. Nach dem letzten gilt er wieder.
  const wholeShare = useRef(groupShares(library, muscles));
  const chosenIn = (group: string) => singleMuscles(library, group).filter((m) => muscles[m.id]);
  const setMuscles = (next: ExerciseForm['muscles']) => edit({ muscles: next && Object.keys(next).length ? next : null });

  const leave = (action: () => void) => {
    // Doppelt getippt, während das Blatt zugeht: nur einmal.
    if (saved.current || between.current) return;
    saved.current = true;
    action();
    void syncNow();
    router.back();
  };
  /** Fragt nach, wenn Eingaben verloren gingen. */
  const unlessEdited = (action: () => void) => {
    if (same(form, before)) action();
    else confirm(t('discardChanges'), '', t('intervalDiscard'), action, true, t('keepEditing'));
  };
  const cancel = () => {
    if (!saved.current && !between.current) unlessEdited(() => router.back());
  };
  const archive = (on: boolean) => unlessEdited(() => leave(() => exerciseActions.setArchived(exercise!.id, on)));
  const save = () => {
    if (between.current) return;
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
    const newType = replaced && form.type !== before.type;
    const askType = () => {
      between.current = false;
      if (newType) confirm(t('newTypeTitle'), t('newTypeBody', { name: exerciseName(before.name) }), t('newTypeConfirm'), write);
      else write();
    };
    const twins = !isNew && name === before.name ? [] : library.exercises.filter((x) => x.id !== exercise?.id && [x.name, exerciseName(x.name)].some((known) => fold(known) === fold(name)));
    const twin = twins.find((x) => !isArchived(library, x.id)) ?? twins[0];
    // Zwei Dialoge nacheinander: iOS muss den ersten erst schließen.
    const anyway = () => {
      if (!newType) return write();
      between.current = true;
      setTimeout(askType, 350);
    };
    if (!twin) askType();
    else if (isNew && isArchived(library, twin.id)) {
      menu(t('nameArchived', { name: exerciseName(twin.name) }), [
        {
          label: t('unarchive'),
          onPress: () => leave(() => {
            exerciseActions.setArchived(twin.id, false);
            if (params.pick) pickCreated(twin.id);
          }),
        },
        { label: t('saveAnyway'), onPress: anyway },
      ]);
    } else confirm(t(isArchived(library, twin.id) ? 'nameArchived' : 'nameTaken', { name: exerciseName(twin.name) }), '', t('saveAnyway'), anyway);
  };
  const remove = () =>
    confirm(t('deleteTemplateTitle', { name: exerciseName(before.name) }), t('deleteExerciseBody'), t('deleteIt'), () => leave(() => exerciseActions.remove(exercise!.id)), true);
  const strength = form.type === 'strength';
  const byGps = RUN_NAMES.includes(fold(form.name.trim()));
  // Was nicht zum Typ passt, wird auch nicht gespeichert.
  const machine = usesMachine(form) ? form.machine : null;
  const how = [form.unilateral && t('unilateral'), machine && t(MACHINE_TEXT[machine].full)].filter(Boolean).join(', ');
  const more = [
    t('notes'), strength && t('bodyweight'), !fixedDomain(form.type) && t('area'), exercise && !archived && t('archive'),
  ].filter(Boolean).join(', ');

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
            <Button label={t('unarchive')} kind="secondary" onPress={() => archive(false)} />
          </Card>
        )}
        <TextInput
          ref={nameField}
          defaultValue={exerciseName(form.name)}
          // Wieder der angezeigte Name: dann bleibt der gespeicherte.
          onChangeText={(name) => setForm((f) => withName(f, name.trim() === exerciseName(before.name) ? before.name : name, before))}
          placeholder={t('exerciseName')}
          accessibilityLabel={t('exerciseName')}
          placeholderTextColor={c.muted}
          autoCorrect={false}
          autoFocus={isNew && !form.name}
          maxLength={80}
          returnKeyType="done"
          style={[styles.name, { backgroundColor: c.field, color: c.text }]}
        />
        <View style={{ gap: space.s }}>
          <Text variant="label" color="muted" accessibilityRole="header">{t('exerciseType')}</Text>
          <Chips>
            {EX_TYPES.map((type) => (
              <Chip key={type} label={t(TYPE_TEXT[type].name)} icon={TYPE_ICON[type]} on={form.type === type} onPress={() => setForm((f) => withType(f, type, before, chosenArea))} />
            ))}
          </Chips>
          <Text variant="small" color="muted">{t(TYPE_TEXT[form.type].hint)}</Text>
          {/* Erkannt wird ein Lauf am Namen. Das soll hier niemand erraten müssen. */}
          {movement && form.type === 'cardio' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
              <Icon name="location.fill" size={12} color={byGps ? 'accentText' : 'muted'} />
              <Text variant="small" color={byGps ? 'accentText' : 'muted'} style={{ flex: 1 }}>{t(byGps ? 'runExercise' : 'runExerciseName')}</Text>
            </View>
          )}
        </View>

        {usesMuscles(form.type) && (
          <Fold
            title={t('muscles')}
            detail={[musclesText(shares, (group) => chosenIn(group).map(muscleName)) || t('musclesNone'), !form.muscles && Object.keys(shares).length ? t('musclesDetected') : ''].filter(Boolean).join('\n')}
            open={openMuscles}
            onToggle={() => setOpenMuscles(!openMuscles)}>
            <Text variant="small" color="muted">{[t('musclesHint'), strength && t('musclesCount')].filter(Boolean).join(' ')}</Text>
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
                    onPress={() => {
                      const next = cycleMuscle(library, muscles, g.id);
                      wholeShare.current[g.id] = groupShares(library, next)[g.id];
                      setMuscles(next);
                    }}
                  />
                );
              })}
            </Chips>
            {Object.keys(shares).length > 0 && (
              <Tap onPress={() => setOpenSingles(!openSingles)} accessibilityState={{ expanded: openSingles }} style={styles.line}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text>{t('singleMuscles')}</Text>
                  <Text variant="small" color="muted">{t('singleMusclesHint')}</Text>
                </View>
                <Icon name={openSingles ? 'chevron.up' : 'chevron.down'} size={14} color="muted" />
              </Tap>
            )}
            {openSingles && MUSCLE_GROUPS.filter((g) => shares[g.id]).map((g) => (
              <View key={g.id} style={{ gap: space.s }}>
                <Text variant="label" color="muted" accessibilityRole="header">{muscleName(g)}</Text>
                <Chips>
                  {singleMuscles(library, g.id).map((m) => (
                    <Chip
                      key={m.id}
                      label={muscleName(m)}
                      spoken={muscles[m.id] ? `${muscleName(m)}, ${t(muscles[m.id] >= 1 ? 'muscleMain' : 'muscleMinor')}` : muscleName(m)}
                      on={!!muscles[m.id]}
                      mark={muscles[m.id] >= 1 ? '✓' : '½'}
                      onPress={() => {
                        if (muscles[g.id]) wholeShare.current[g.id] = muscles[g.id];
                        setMuscles(cycleSingle(library, muscles, m.id, wholeShare.current[g.id]));
                      }}
                    />
                  ))}
                </Chips>
              </View>
            ))}
            {form.muscles && <Button label={t('musclesReset')} kind="plain" onPress={() => setMuscles(null)} />}
          </Fold>
        )}

        {usesSides(form.type) && (
          <Fold
            title={t(usesMachine(form) ? 'howMachine' : 'how')}
            detail={how || t(usesMachine(form) ? 'howMachineHint' : 'howHint')}
            open={openHow}
            onToggle={() => setOpenHow(!openHow)}>
            <View style={styles.line}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text>{t('unilateral')}</Text>
                <Text variant="small" color="muted">{t('unilateralHint')}</Text>
              </View>
              <Switch
                value={form.unilateral}
                onValueChange={(unilateral) => edit({ unilateral })}
                accessibilityLabel={t('unilateral')}
                trackColor={{ true: c.accentText }}
              />
            </View>
            {usesMachine(form) && (
              <View style={{ gap: space.s }}>
                <Text>{t('machine')}</Text>
                <Chips>
                  {MACHINES.map((x) => (
                    <Chip key={x} label={t(MACHINE_TEXT[x].name)} spoken={t(MACHINE_TEXT[x].full)} on={machine === x} mark="✓" onPress={() => setForm((f) => withMachine(f, f.machine === x ? null : x, before))} />
                  ))}
                </Chips>
                <Text variant="small" color="muted">{t(machine ? MACHINE_TEXT[machine].hint : 'machineHint')}</Text>
              </View>
            )}
          </Fold>
        )}

        <Fold title={t('more')} detail={more} open={openMore} onToggle={() => setOpenMore(!openMore)}>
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
          {strength && (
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
              <Text variant="small" color="muted">{t('areaHint')}</Text>
              <Chips>
                <Chip label={t('areaGym')} on={form.domain === 'gym'} mark="✓" onPress={() => chooseArea('gym')} />
                <Chip label={t('areaMobility')} on={form.domain === 'mobility'} mark="✓" onPress={() => chooseArea('mobility')} />
              </Chips>
            </View>
          )}
          {exercise && !archived && (
            <View>
              <Button label={t('archive')} kind="secondary" onPress={() => archive(true)} />
              <Text variant="small" color="muted" style={{ marginTop: space.s }}>{t('archiveBody')}</Text>
            </View>
          )}
          {exercise && !trained && <Button label={t('deleteExercise')} kind="danger" onPress={remove} />}
        </Fold>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!ready || !form.name.trim()} onPress={save} />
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
