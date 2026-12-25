import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Switch, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { same } from '../../core/edits';
import { formOfProgram, MAX_UNITS, spread, unitsOf, type ProgramForm } from '../../core/program';
import { programCode } from '../../core/share';
import { longDay } from '../../features/history';
import { editTemplate, shareCode } from '../../features/template-menu';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { fullLibrary, isReady, programActions, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { confirm, menu } from '../../ui/dialogs';
import { Button, Card, Group, IconButton, Row, Tap, Text } from '../../ui/kit';
import { MoveButtons } from '../../ui/MoveButtons';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';
import { radius, space, TOUCH, useColors } from '../../ui/theme';

/** Programm anlegen oder ändern: welche Vorlage an welchem Tag, oder einfach nacheinander. */
export default function EditProgram() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  // Stand beim Öffnen: Gespeichert wird nur, was sich seitdem geändert hat.
  const [before] = useState<ProgramForm>(() => {
    const program = library.programs.find((x) => x.id === id);
    if (program) return formOfProgram(program, library.profile.activeProgramId === id);
    return { name: '', inOrder: true, days: spread([]), active: false };
  });
  const [form, setForm] = useState<ProgramForm>(() => (id ? before : { ...before, active: !library.profile.activeProgramId }));
  const [opened] = useState(form);
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);
  const done = useRef(false);

  const edit = (patch: Partial<ProgramForm>) => setForm((f) => ({ ...f, ...patch }));
  const units = unitsOf(form.days);
  const templates = library.templates.filter((x) => x.type === 'training');
  const nameOf = (template: string) => library.templates.find((x) => x.id === template)?.name ?? t('templateDeleted');

  const unitText = (template: string | null) => (template ? nameOf(template) : t('restDay'));
  // Bei großer Schrift passen Tag und Vorlage nicht nebeneinander.
  const bigText = useWindowDimensions().fontScale > 1.2;
  const replaced = library.programs.find((x) => x.id === library.profile.activeProgramId && x.id !== id);

  const leave = (action: () => void) => {
    // Doppelt getippt, während das Blatt zugeht: nur einmal.
    if (done.current) return;
    done.current = true;
    action();
    void syncNow();
    router.back();
  };
  const cancel = () => {
    if (done.current) return;
    if (same(form, opened)) router.back();
    else confirm(t('discardChanges'), '', t('intervalDiscard'), () => router.back(), true, t('keepEditing'));
  };
  const save = () => {
    if (!form.name.trim()) {
      nameField.current?.focus();
      return;
    }
    leave(() => {
      haptic.success();
      programActions.save(id ?? null, before, form);
    });
  };
  const share = () => {
    const program = library.programs.find((x) => x.id === id);
    if (program) shareCode(program.name, programCode(library, program));
  };
  const remove = () => confirm(
    t('deleteTemplateTitle', { name: before.name }), t('deleteProgramBody'), t('deleteIt'),
    () => leave(() => programActions.remove(id!)), true,
  );

  const chooseDay = (day: number) => menu(longDay(day), [
    ...(form.days[day] ? [{ label: t('restDay'), onPress: () => edit({ days: form.days.map((x, i) => (i === day ? null : x)) }) }] : []),
    ...templates.map((x) => ({ label: x.name, onPress: () => edit({ days: form.days.map((old, i) => (i === day ? x.id : old)) }) })),
  ]);
  const setUnits = (next: string[]) => edit({ days: spread(next) });
  const move = (i: number, to: number) => {
    const next = units.filter((_, k) => k !== i);
    next.splice(to, 0, units[i]);
    setUnits(next);
    AccessibilityInfo.announceForAccessibility(t('movedTo', { name: nameOf(units[i]), i: to + 1, n: units.length }));
  };
  const unitMenu = (i: number) => menu(nameOf(units[i]), [
    { label: t('remove'), danger: true, onPress: () => setUnits(units.filter((_, k) => k !== i)) },
  ]);
  const addUnit = () => menu(t('addTemplate'), templates.map((x) => ({ label: x.name, onPress: () => setUnits([...units, x.id]) })));

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: t(id ? 'program' : 'newProgram'),
          headerLeft: () => <Tap onPress={cancel} style={styles.cancel}><Text color="accentText">{t('cancel')}</Text></Tap>,
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: space.l, gap: space.xl }}>
        <TextInput
          ref={nameField}
          defaultValue={form.name}
          onChangeText={(name) => edit({ name })}
          placeholder={t('programName')}
          accessibilityLabel={t('programName')}
          placeholderTextColor={c.muted}
          maxLength={80}
          returnKeyType="done"
          style={[styles.name, { backgroundColor: c.field, color: c.text }]}
        />
        <View style={{ gap: space.s }}>
          <Chips>
            <Chip label={t('inOrder')} on={form.inOrder} icon="list.bullet" onPress={() => edit({ inOrder: true })} />
            <Chip label={t('onWeekdays')} on={!form.inOrder} icon="calendar" onPress={() => edit({ inOrder: false })} />
          </Chips>
          <Text variant="small" color="muted">{t(form.inOrder ? 'inOrderHint' : 'onWeekdaysHint')}</Text>
        </View>

        {!templates.length && (
          <Card>
            <Text color="muted">{t('programNeedsTemplate')}</Text>
            <Button label={t('newTemplate')} icon="plus" kind="secondary" onPress={() => editTemplate()} />
          </Card>
        )}
        {!form.inOrder && (
          <Group>
            {form.days.map((template, day) => (
              <Row
                key={day}
                first={day === 0}
                title={longDay(day)}
                detail={bigText ? unitText(template) : undefined}
                right={bigText ? undefined : <Text color={template ? 'accentText' : 'muted'} style={styles.day}>{unitText(template)}</Text>}
                onPress={() => chooseDay(day)}
              />
            ))}
          </Group>
        )}
        {form.inOrder && units.length > 0 && (
          <Card style={{ padding: 0, gap: 0 }}>
            {units.map((template, i) => (
              <Animated.View layout={LinearTransition.duration(200)} key={`${template}-${units.slice(0, i).filter((x) => x === template).length}`} style={[styles.unit, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                <View accessible style={styles.unitName}>
                  <View style={[styles.number, { backgroundColor: c.field }]}><Text variant="label" color="accentText">{i + 1}</Text></View>
                  <Text style={{ flex: 1 }}>{nameOf(template)}</Text>
                </View>
                {units.length > 1 && <MoveButtons name={nameOf(template)} index={i} count={units.length} onMove={(by) => move(i, i + by)} />}
                <IconButton icon="ellipsis" label={`${t('more')}: ${nameOf(template)}`} onPress={() => unitMenu(i)} />
              </Animated.View>
            ))}
          </Card>
        )}
        {form.inOrder && templates.length > 0 && units.length < MAX_UNITS && (
          <Button label={t('addTemplate')} icon="plus" kind="secondary" onPress={addUnit} />
        )}

        <Group>
          <Row
            first
            title={t('activeProgram')}
            detail={form.active && replaced ? t('replacesProgram', { name: replaced.name }) : t('activeProgramHint')}
            right={<Switch value={form.active} onValueChange={(active) => edit({ active })} accessibilityLabel={t('activeProgram')} trackColor={{ true: c.accentText }} />}
          />
        </Group>
        {id && same(form, opened) && <Button label={t('shareIt')} icon="square.and.arrow.up.fill" kind="secondary" onPress={share} />}
        {id && <Button label={t('deleteProgram')} kind="danger" onPress={remove} />}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!ready || !units.length} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  name: { minHeight: 52, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 20, fontWeight: '700' },
  day: { flexShrink: 1, maxWidth: '62%', textAlign: 'right' },
  unit: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingLeft: space.l, paddingRight: space.s },
  unitName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s },
  number: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
