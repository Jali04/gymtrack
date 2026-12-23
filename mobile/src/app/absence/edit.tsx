import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { absencesOf, dayKey, daysBetween, lastDay, MODES, shiftDay } from '../../core/ease';
import type { AbsenceMode } from '../../core/types';
import { ABSENCE_ICON, ABSENCE_NAME } from '../../features/absence';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { absenceActions, fullLibrary, isReady, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { DateField } from '../../ui/DateField';
import { confirm } from '../../ui/dialogs';
import { Button, Group, Row, Tap, Text } from '../../ui/kit';
import { space, TOUCH, useColors } from '../../ui/theme';

const HINT: Record<AbsenceMode, TextKey> = { sick: 'sickHint', vacation: 'vacationHint', travel: 'vacationHint', deload: 'deloadHint' };

export default function EditAbsence() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, mode: preset } = useLocalSearchParams<{ id?: string; mode?: AbsenceMode }>();
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const today = dayKey(Date.now());
  const [before] = useState(() => {
    const old = absencesOf(library).find((a) => a.id === id);
    return old
      ? { mode: old.mode, from: old.from, end: old.to, week: old.mode === 'deload' ? lastDay(old) : shiftDay(old.from, 6) }
      : { mode: preset && MODES.includes(preset) ? preset : 'sick', from: today, end: null as string | null, week: shiftDay(today, 6) };
  });
  const [form, setForm] = useState(before);
  const left = useRef(false);
  // Der Deload hat sein eigenes Ende, damit beim Wechseln der Art keines verloren geht.
  const { mode, from } = form;
  const to = mode === 'deload' ? form.week : form.end;

  const leave = (action: () => void) => {
    if (left.current) return;
    left.current = true;
    haptic.success();
    action();
    void syncNow();
    router.back();
  };
  const changed = JSON.stringify(form) !== JSON.stringify(before);
  const cancel = () => {
    if (changed) confirm(t('discardChanges'), '', t('intervalDiscard'), () => router.back(), true, t('keepEditing'));
    else router.back();
  };
  const setTo = (day: string | null) => setForm(mode === 'deload' ? { ...form, week: day ?? form.week } : { ...form, end: day });
  const setFrom = (day: string) => {
    // Was erst noch beginnt, kann nicht schon laufen.
    const end = form.end == null ? (day > today ? day : null) : form.end < day ? day : form.end;
    setForm({ ...form, from: day, end, week: shiftDay(day, daysBetween(from, form.week)) });
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: t(id ? 'editEntry' : 'addAbsence'),
          headerLeft: () => <Tap onPress={cancel} style={styles.cancel}><Text color="accentText">{t('cancel')}</Text></Tap>,
        }}
      />
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.xl }}>
        <View style={{ gap: space.s }}>
          <Chips>
            {[...MODES, ...(before.mode === 'travel' ? ['travel' as const] : [])].map((m) => (
              <Chip key={m} label={t(ABSENCE_NAME[m])} icon={ABSENCE_ICON[m]} on={mode === m} onPress={() => setForm({ ...form, mode: m, end: form.end ?? (from > today ? from : null) })} />
            ))}
          </Chips>
          <Text variant="small" color="muted">{t(HINT[mode])}</Text>
        </View>
        <Group>
          <Row first title={t('dateFrom')} right={<DateField label={t('dateFrom')} value={from} onChange={setFrom} />} />
          {mode !== 'deload' && from <= today && (
            <Row
              title={t('ongoing')}
              right={
                <Switch
                  value={to == null}
                  onValueChange={(on) => setTo(on ? null : today)}
                  accessibilityLabel={t('ongoing')}
                  trackColor={{ true: c.accentText }}
                />
              }
            />
          )}
          {to != null && <Row title={t('dateTo')} right={<DateField label={t('dateTo')} value={to} min={from} onChange={setTo} />} />}
        </Group>
        {id && (
          <Button
            label={t('deleteEntry')}
            kind="danger"
            onPress={() => confirm(t('deleteEntryTitle'), t('deleteEntryBody'), t('deleteIt'), () => leave(() => absenceActions.remove(id)), true)}
          />
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.m, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!ready} onPress={() => (id && !changed ? router.back() : leave(() => absenceActions.save({ id, mode, from, to })))} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
