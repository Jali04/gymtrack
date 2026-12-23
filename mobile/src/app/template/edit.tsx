import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { findExercise } from '../../core/exercises';
import { targetOf } from '../../core/targets';
import { targetText } from '../../features/history';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { draftActions, fullLibrary, useApp } from '../../state/store';
import { confirm, menu } from '../../ui/dialogs';
import { Button, Card, IconButton, Tap, Text } from '../../ui/kit';
import { radius, space, TOUCH, useColors } from '../../ui/theme';

function cancel() {
  if (draftActions.changed()) confirm(t('discardChanges'), '', t('discard'), () => router.back(), true);
  else router.back();
}

export default function EditTemplate() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const draft = useApp((s) => s.draft);
  const library = useApp(fullLibrary);
  // Nach einem Neustart der App gibt es keinen Entwurf mehr.
  useEffect(() => {
    if (!draft) router.back();
  }, [draft]);
  if (!draft) return null;

  const ids = draft.exerciseIds;
  const move = (i: number, to: number) => {
    const next = ids.filter((_, k) => k !== i);
    next.splice(to, 0, ids[i]);
    draftActions.edit({ exerciseIds: next });
  };
  const openMenu = (i: number, name: string) =>
    menu(name, [
      ...(i > 0 ? [{ label: t('moveUp'), onPress: () => move(i, i - 1) }] : []),
      ...(i < ids.length - 1 ? [{ label: t('moveDown'), onPress: () => move(i, i + 1) }] : []),
      { label: t('removeExercise'), danger: true, onPress: () => draftActions.edit({ exerciseIds: ids.filter((_, k) => k !== i) }) },
    ]);
  const save = () => {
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
        {ids.length > 0 && (
          <Card style={{ padding: 0, gap: 0 }}>
            {ids.map((exId, i) => {
              const name = findExercise(library, exId)?.name;
              const target = targetOf(draft, exId);
              return (
                <View key={`${exId}-${i}`} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
                  <Tap
                    disabled={!name}
                    onPress={() => router.push({ pathname: '/template/target', params: { exId } })}
                    style={styles.exercise}>
                    <Text>{name ?? t('exerciseGone')}</Text>
                    {name && (
                      <Text variant="small" color={target ? 'muted' : 'accentText'}>
                        {target ? `${t('target')}: ${targetText(target)}` : t('setTarget')}
                      </Text>
                    )}
                  </Tap>
                  <IconButton icon="ellipsis" label={`${t('more')}: ${name ?? t('exerciseGone')}`} onPress={() => openMenu(i, name ?? t('exerciseGone'))} />
                </View>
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
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.m, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!draft.name.trim() || !ids.length} onPress={save} />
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
