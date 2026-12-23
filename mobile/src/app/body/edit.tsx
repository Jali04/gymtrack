import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, TextInput, View } from 'react-native';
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
  const [before] = useState(() => ({
    weight: old ? bodyWeightNumber(old.weight, unit, lang) : '', day: dayKey(old?.date ?? Date.now()),
    fat: old?.bf ? numberText(old.bf, lang) : '', note: old?.note ?? '',
  }));
  const [form, setForm] = useState(before);
  const [tried, setTried] = useState(false);
  const left = useRef(false);
  const weightField = useRef<ComponentRef<typeof TextInput>>(null);
  const fatField = useRef<ComponentRef<typeof TextInput>>(null);

  // Unverändert bleiben die genauen Werte, sonst rundete jedes Öffnen sie auf die Anzeige.
  const sameWeight = !!old && form.weight === before.weight;
  const sameFat = !!old && form.fat === before.fat;
  const weight = sameWeight ? old.weight : toKg(form.weight, unit);
  const fat = sameFat ? old.bf ?? null : form.fat.trim() ? parseNum(form.fat) : null;
  const within = (v: number | null, [from, to]: readonly [number, number]) => v != null && v >= from && v <= to;
  const weightOk = sameWeight || within(weight, WEIGHT_RANGE);
  const fatOk = !form.fat.trim() || sameFat || within(fat, FAT_RANGE);
  const changed = JSON.stringify(form) !== JSON.stringify(before);

  const weightError = t('weightInvalid', { from: Math.ceil(weightIn(WEIGHT_RANGE[0], unit)), to: Math.floor(weightIn(WEIGHT_RANGE[1], unit)), unit });
  const fatError = t('fatInvalid', { from: FAT_RANGE[0], to: FAT_RANGE[1] });
  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  const leave = (action: () => void) => {
    if (left.current) return;
    haptic.success();
    action();
    void syncNow();
    back();
  };
  const cancel = () => {
    if (changed) confirm(t('discardChanges'), '', t('intervalDiscard'), back, true, t('keepEditing'));
    else back();
  };
  const save = () => {
    if (id && !changed) return back();
    if (!weightOk || !fatOk) {
      haptic.warning();
      setTried(true);
      (weightOk ? fatField : weightField).current?.focus();
      return AccessibilityInfo.announceForAccessibility(weightOk ? fatError : weightError);
    }
    leave(() => saveMeasurement(old ?? null, { date: measuredAt(form.day, Date.now(), old?.date), weight: weight!, bf: fat, note: form.note.trim() || null }));
  };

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
              ref={weightField}
              value={form.weight}
              // Der letzte Stand nur als Hinweis: Sonst wäre er mit einem Tipp versehentlich die Messung von heute.
              placeholder={list[0] ? bodyWeightNumber(list[0].weight, unit, lang) : undefined}
              placeholderTextColor={c.muted}
              onChangeText={(text) => setForm({ ...form, weight: text })}
              accessibilityLabel={t('weightField', { unit })}
              keyboardType="decimal-pad"
              autoFocus={!id}
              selectTextOnFocus
              maxLength={6}
              maxFontSizeMultiplier={1}
              style={[styles.number, { color: c.text }]}
            />
            <Text variant="title" color="muted">{unit}</Text>
          </View>
          {tried && !weightOk && <Text variant="small" color="danger">{weightError}</Text>}
        </View>
        <Group>
          <Row first title={t('measureDate')} right={<DateField label={t('measureDate')} value={form.day} max={dayKey(Date.now())} onChange={(day) => setForm({ ...form, day })} />} />
          <Row
            title={t('bodyFat')}
            right={
              <TextInput
                ref={fatField}
                value={form.fat}
                onChangeText={(text) => setForm({ ...form, fat: text })}
                placeholder={t('optionalField')}
                placeholderTextColor={c.muted}
                accessibilityLabel={t('bodyFat')}
                keyboardType="decimal-pad"
                maxLength={5}
                maxFontSizeMultiplier={1.6}
                style={[styles.small, { color: c.text }]}
              />
            }
          />
        </Group>
        {tried && !fatOk && <Text variant="small" color="danger">{fatError}</Text>}
        <TextInput
          defaultValue={form.note}
          onChangeText={(note) => setForm((f) => ({ ...f, note }))}
          placeholder={t('measureNote')}
          placeholderTextColor={c.muted}
          accessibilityLabel={t('measureNote')}
          multiline
          maxLength={500}
          maxFontSizeMultiplier={1.6}
          style={[styles.note, { backgroundColor: c.card, color: c.text }]}
        />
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
  number: { fontSize: 48, fontWeight: '800', width: 160, textAlign: 'right', fontVariant: ['tabular-nums'], padding: 0 },
  note: { minHeight: 80, borderRadius: radius.card, borderCurve: 'continuous', padding: space.l, fontSize: 17, textAlignVertical: 'top' },
  small: { minWidth: 110, minHeight: TOUCH, fontSize: 17, textAlign: 'right', padding: 0 },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
