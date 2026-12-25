import { router, Stack } from 'expo-router';
import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findExercise } from '../../core/exercises';
import { targetOf } from '../../core/targets';
import { targetText } from '../../features/history';
import { haptic } from '../../lib/haptics';
import { exerciseName, t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { draftActions, fullLibrary, useApp } from '../../state/store';
import { confirm, menu } from '../../ui/dialogs';
import { Button, Card, IconButton, Tap, Text } from '../../ui/kit';
import { MoveButtons } from '../../ui/MoveButtons';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';
import { radius, space, TOUCH, useColors } from '../../ui/theme';

function cancel() {
  if (draftActions.touched()) confirm(t('discardChanges'), '', t('intervalDiscard'), () => router.back(), true, t('keepEditing'));
  else router.back();
}

export default function EditTemplate() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const draft = useApp((s) => s.draft);
  const base = useApp((s) => s.draftBase);
  const opened = useApp((s) => s.draftOpened);
  const library = useApp(fullLibrary);
  const keyboard = useKeyboardHeight();
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);
  const saved = useRef(false);
  // Nach einem Neustart der App gibt es keinen Entwurf mehr.
  useEffect(() => {
    if (!draft) router.back();
  }, [draft]);
  if (!draft) return null;

  const ids = draft.exerciseIds;
  const proposed = base && opened && base.exerciseIds.join() !== opened.exerciseIds.join();
  const nameOf = (exId: string) => exerciseName(findExercise(library, exId)?.name ?? t('exerciseGone'));
  const move = (i: number, to: number) => {
    const next = ids.filter((_, k) => k !== i);
    next.splice(to, 0, ids[i]);
    draftActions.edit({ exerciseIds: next });
    AccessibilityInfo.announceForAccessibility(t('movedTo', { name: nameOf(ids[i]), i: to + 1, n: ids.length }));
  };
  const openMenu = (i: number, name: string) =>
    menu(name, [
      ...(i > 1 ? [{ label: t('moveTop'), onPress: () => move(i, 0) }] : []),
      ...(i < ids.length - 2 ? [{ label: t('moveBottom'), onPress: () => move(i, ids.length - 1) }] : []),
      { label: t('removeExercise'), danger: true, onPress: () => draftActions.edit({ exerciseIds: ids.filter((_, k) => k !== i) }) },
    ]);
  const save = () => {
    if (saved.current) return;
    if (!draft.name.trim()) {
      nameField.current?.focus();
      return;
    }
    saved.current = true;
    haptic.success();
    draftActions.save();
    void syncNow();
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Tap onPress={cancel} style={styles.cancel}><Text color="accentText">{t('cancel')}</Text></Tap>
          ),
        }}
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <TextInput
          ref={nameField}
          defaultValue={draft.name}
          onChangeText={(name) => draftActions.edit({ name })}
          placeholder={t('templateName')}
          accessibilityLabel={t('templateName')}
          placeholderTextColor={c.muted}
          maxLength={80}
          returnKeyType="done"
          style={[styles.name, { backgroundColor: c.field, color: c.text }]}
        />
        {ids.length === 0 && <Text color="muted">{t('templateAddFirst')}</Text>}
        {proposed && <Text variant="small" color="muted">{t('templateProposal')}</Text>}
        {ids.length > 0 && (
          <Card style={{ padding: 0, gap: 0 }}>
            {ids.map((exId, i) => {
              const saved = findExercise(library, exId)?.name;
              const name = saved && exerciseName(saved);
              const target = targetOf(draft, exId);
              return (
                <Animated.View layout={LinearTransition.duration(200)} key={`${exId}-${ids.slice(0, i).filter((x) => x === exId).length}`} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                  <Tap
                    disabled={!name}
                    onPress={() => router.push({ pathname: '/template/target', params: { exId } })}
                    style={styles.exercise}>
                    <Text>{!name ? t('exerciseGone') : proposed && !base.exerciseIds.includes(exId) ? t('sharedNew', { name }) : name}</Text>
                    {name && (
                      <Text variant="small" color={target ? 'muted' : 'accentText'}>
                        {target ? `${t('target')}: ${targetText(target)}` : t('setTarget')}
                      </Text>
                    )}
                  </Tap>
                  {ids.length > 1 && <MoveButtons name={name ?? t('exerciseGone')} index={i} count={ids.length} onMove={(by) => move(i, i + by)} />}
                  <IconButton icon="ellipsis" label={`${t('more')}: ${name ?? t('exerciseGone')}`} onPress={() => openMenu(i, name ?? t('exerciseGone'))} />
                </Animated.View>
              );
            })}
          </Card>
        )}
        <Button
          label={t('addExercise')}
          icon="plus"
          kind="secondary"
          onPress={() => router.push({ pathname: '/exercises', params: { for: 'template' } })}
        />
        {!base && !draftActions.changed() && (
          <Button label={t('insertShared')} icon="square.and.arrow.down.fill" kind="plain" onPress={() => router.replace('/template/import')} />
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!ids.length} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  name: { minHeight: 52, borderRadius: radius.field, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 20, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: space.s },
  exercise: { flex: 1, minHeight: 60, justifyContent: 'center', gap: 2, paddingLeft: space.l, paddingVertical: space.m },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
