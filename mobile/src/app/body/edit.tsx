import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FAT_RANGE, measuredAt, measurementsOf, WEIGHT_RANGE } from '../../core/body';
import { dayKey } from '../../core/ease';
import { numberText, parseNum, toKg, weightIn } from '../../core/format';
import { bodyWeightNumber } from '../../features/progress';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { deleteItem, fullLibrary, isReady, langOf, saveMeasurement, unitOf, useApp } from '../../state/store';
import { DateField } from '../../ui/DateField';
import { confirm } from '../../ui/dialogs';
import { Button, Group, Row, Tap, Text } from '../../ui/kit';
import { radius, space, TOUCH, useColors } from '../../ui/theme';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';

export default function EditMeasurement() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const list = measurementsOf(useApp(fullLibrary));
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const ready = useApp(isReady);
  const [old] = useState(() => list.find((m) => m.id === id));
  // Neu beginnt mit dem letzten Gewicht: Meist ändert sich nur die Stelle nach dem Komma.
  const [before] = useState(() => {
    const start = old ?? list[0];
    return {
      weight: start ? bodyWeightNumber(start.weight, unit, lang) : '', day: dayKey(old?.date ?? Date.now()),
      fat: old?.bf ? numberText(old.bf, lang) : '', note: old?.note ?? '',
    };
  });
  const [form, setForm] = useState(before);
  const [tried, setTried] = useState(false);
  const left = useRef(false);

  // Unverändert bleibt das genaue Gewicht, sonst rundete jedes Öffnen es auf die Anzeige.
  const weight = old && form.weight === before.weight ? old.weight : toKg(form.weight, unit);
  const fat = form.fat.trim() ? parseNum(form.fat) : null;
  const within = (v: number | null, [from, to]: readonly [number, number]) => v != null && v >= from && v <= to;
  const weightOk = within(weight, WEIGHT_RANGE);
  const fatOk = !form.fat.trim() || (old && form.fat === before.fat) || within(fat, FAT_RANGE);
  const changed = JSON.stringify(form) !== JSON.stringify(before);

  const leave = (action: () => void) => {
    if (left.current) return;
    left.current = true;
    haptic.success();
    action();
    void syncNow();
    router.back();
  };
  const cancel = () => {
    if (changed) confirm(t('discardChanges'), '', t('intervalDiscard'), () => router.back(), true, t('keepEditing'));
    else router.back();
  };
  const save = () => {
    if (id && !changed) return router.back();
    if (!weightOk || !fatOk) {
      haptic.warning();
      return setTried(true);
    }
    leave(() => saveMeasurement(id, { date: measuredAt(form.day, Date.now(), old?.date), weight: weight!, bf: fat, note: form.note.trim() || null }));
  };
  const limits = ([from, to]: readonly [number, number]) => ({ from: Math.ceil(weightIn(from, unit)), to: Math.floor(weightIn(to, unit)), unit });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: t(id ? 'editWeight' : 'addWeight'),
          headerLeft: () => <Tap onPress={cancel} style={styles.cancel}><Text color="accentText">{t('cancel')}</Text></Tap>,
        }}
      />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: space.l, gap: space.xl }}>
        <View style={{ gap: space.s }}>
          <View style={[styles.weight, { backgroundColor: c.card }]}>
            <TextInput
              value={form.weight}
              onChangeText={(text) => setForm({ ...form, weight: text })}
              accessibilityLabel={t('weightField', { unit })}
              keyboardType="decimal-pad"
              autoFocus={!id}
              selectTextOnFocus
              maxLength={6}
              maxFontSizeMultiplier={1.3}
              style={[styles.number, { color: c.text }]}
            />
            <Text variant="title" color="muted">{unit}</Text>
          </View>
          {tried && !weightOk && <Text variant="small" color="danger" accessibilityLiveRegion="polite">{t('weightInvalid', limits(WEIGHT_RANGE))}</Text>}
        </View>
        <Group>
          <Row first title={t('measureDate')} right={<DateField label={t('measureDate')} value={form.day} max={dayKey(Date.now())} onChange={(day) => setForm({ ...form, day })} />} />
          <Row
            title={t('bodyFat')}
            right={
              <TextInput
                value={form.fat}
                onChangeText={(text) => setForm({ ...form, fat: text })}
                placeholder={t('optionalField')}
                placeholderTextColor={c.muted}
                accessibilityLabel={t('bodyFat')}
                keyboardType="decimal-pad"
                maxLength={5}
                style={[styles.small, { color: c.text }]}
              />
            }
          />
          <Row
            title={t('measureNote')}
            right={
              <TextInput
                value={form.note}
                onChangeText={(note) => setForm({ ...form, note })}
                placeholder={t('optionalField')}
                placeholderTextColor={c.muted}
                accessibilityLabel={t('measureNote')}
                maxLength={200}
                style={[styles.small, { color: c.text, width: 200 }]}
              />
            }
          />
        </Group>
        {tried && !fatOk && <Text variant="small" color="danger" accessibilityLiveRegion="polite">{t('fatInvalid', { from: FAT_RANGE[0], to: FAT_RANGE[1] })}</Text>}
        {id && (
          <Button
            label={t('deleteMeasurement')}
            kind="danger"
            onPress={() => confirm(t('deleteMeasurementTitle'), t('deleteMeasurementBody'), t('deleteIt'), () => leave(() => deleteItem('measurements', id)), true)}
          />
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!ready || !form.weight.trim()} onPress={save} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  weight: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: space.s, borderRadius: radius.card, borderCurve: 'continuous', padding: space.l },
  number: { fontSize: 48, fontWeight: '800', width: 150, textAlign: 'right', fontVariant: ['tabular-nums'], padding: 0 },
  small: { width: 110, minHeight: TOUCH, fontSize: 17, textAlign: 'right', padding: 0 },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
