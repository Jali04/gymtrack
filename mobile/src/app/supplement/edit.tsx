import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fold } from '../../core/exercises';
import { numberText } from '../../core/format';
import { doseOf, FORMS, FREQUENCIES, intakesOf, MAX_STOCK, parseAmount, restOf, timeOf, TIMES, unitFactor, withDose, withRest } from '../../core/supplements';
import type { Supplement } from '../../core/types';
import { uid } from '../../core/workout';
import { longDay } from '../../features/history';
import { StockHint } from '../../features/StockHint';
import { dayName, setActive, TIME_ICON, TIME_NAME, unitChoices, unitSpoken, unitText, WEEK } from '../../features/supplement';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { fullLibrary, langOf, saveSupplement, supplementsReady, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { confirm } from '../../ui/dialogs';
import { Button, Card, Icon, Tap, Text } from '../../ui/kit';
import { Stepper } from '../../ui/Stepper';
import { radius, space, TOUCH, useColors } from '../../ui/theme';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';

const FORM_NAME: Record<(typeof FORMS)[number], TextKey> = { capsule: 'formCapsule', tablet: 'formTablet', powder: 'formPowder', liquid: 'formLiquid' };
const FREQUENCY_NAME: Record<(typeof FREQUENCIES)[number], TextKey> = { daily: 'daily', weekdays: 'certainDays', every_x_days: 'everyFewDays' };
const EVERY = [2, 30] as const;

const blank = (): Supplement => ({
  id: `sup_${uid()}`, name: '', form: null, time: 'egal', dose: { amount: null, unit: null, stock: null, takenThen: 0 }, plan: { frequency: 'daily', days: null, every: null },
  state: { active: true, pauses: [] }, color: null, notes: null, scoop: null, createdAt: Date.now(),
});

export default function EditSupplement() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const library = useApp(fullLibrary);
  const ready = useApp(supplementsReady);
  const lang = useApp(langOf);
  const [old] = useState(() => library.supplements?.find((x) => x.id === id));
  const [start] = useState(() => old ?? blank());
  const [before] = useState(() => {
    const rest = restOf(start, intakesOf(library, start.id));
    return {
      name: start.name, amount: doseOf(start) ? numberText(doseOf(start)!, lang, 4) : start.dose.amount ?? '', unit: start.dose.unit, time: timeOf(start),
      frequency: FREQUENCIES.find((f) => f === start.plan.frequency) ?? 'daily', days: start.plan.days ?? [], every: start.plan.every ?? 2,
      form: start.form, stock: rest == null ? '' : numberText(rest, lang, 4), notes: start.notes ?? '',
    };
  });
  const [form, setForm] = useState(before);
  const [more, setMore] = useState(!!(before.stock || before.notes));
  // Unberührt gilt beim Speichern der Stand von dann: Vielleicht wurde währenddessen woanders aufgefüllt.
  const [stockTyped, setStockTyped] = useState(false);
  const [unitLost, setUnitLost] = useState(false);
  const [tried, setTried] = useState(false);
  const left = useRef(false);
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const daysAt = useRef(0);
  const nameField = useRef<ComponentRef<typeof TextInput>>(null);
  const amountField = useRef<ComponentRef<typeof TextInput>>(null);
  const stockField = useRef<ComponentRef<typeof TextInput>>(null);
  const edit = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const changed = JSON.stringify(form) !== JSON.stringify(before);

  // Älteres wie „1 Messlöffel“ bleibt, solange es niemand ändert.
  const sameAmount = form.amount === before.amount;
  const dose = sameAmount ? doseOf(start) : parseAmount(form.amount, lang);
  const amountOk = sameAmount || !form.amount.trim() || !!dose;
  const unitOk = !form.amount.trim() || !!form.unit || (sameAmount && !before.unit);
  const stock = /^0+$/.test(form.stock.trim()) ? 0 : parseAmount(form.stock, lang, MAX_STOCK);
  const stockOk = !stockTyped || !form.stock.trim() || stock != null;
  const daysOk = form.frequency !== 'weekdays' || form.days.length > 0;
  const chooseUnit = (unit: string) => {
    setUnitLost(false);
    if (unit === before.unit && !stockTyped) return edit({ unit, stock: before.stock });
    const factor = unitFactor(form.unit, unit);
    setUnitLost(!!form.stock.trim() && !factor);
    edit({ unit, stock: stock == null || !factor ? '' : numberText(stock * factor, lang, 4) });
  };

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
  const unlessEdited = (action: () => void) => {
    if (changed) confirm(t('discardChanges'), '', t('intervalDiscard'), action, true, t('keepEditing'));
    else action();
  };
  const fail = (message: TextKey, field?: ComponentRef<typeof TextInput> | null) => {
    haptic.warning();
    setTried(true);
    field?.focus();
    AccessibilityInfo.announceForAccessibility(t(message));
  };
  const write = () => leave(() => {
    const taken = intakesOf(library, start.id);
    const amount = sameAmount ? start.dose.amount : dose?.toString() ?? null;
    const now = library.supplements?.find((x) => x.id === start.id)?.dose;
    const sameDose = now && now.amount === start.dose.amount && now.unit === start.dose.unit;
    const opened = sameDose ? { ...start, dose: now } : start;
    const plan = { frequency: form.frequency, days: form.frequency === 'weekdays' ? [...form.days].sort() : null, every: form.frequency === 'every_x_days' ? form.every : null };
    const samePlan = form.frequency === before.frequency && form.days === before.days && form.every === before.every;
    const next = withDose({
      ...opened, name: form.name.trim(), time: form.time === before.time ? start.time : form.time, form: form.form, notes: form.notes.trim() || null,
      plan: samePlan ? start.plan : plan,
    }, { amount, unit: form.unit }, taken);
    saveSupplement(old ? opened : null, stockTyped ? withRest(next, stock, taken) : next);
  });
  const save = () => {
    if (id && !changed) return back();
    if (!form.name.trim()) return fail('nameMissing', nameField.current);
    if (!amountOk) return fail('amountInvalid', amountField.current);
    if (!unitOk) {
      page.current?.scrollTo({ y: 0 });
      return fail('pickUnit');
    }
    if (!daysOk) {
      page.current?.scrollTo({ y: daysAt.current });
      return fail('pickDays');
    }
    if (!stockOk) {
      setMore(true);
      return fail('stockInvalid', stockField.current);
    }
    const twin = form.name === before.name ? undefined : library.supplements?.find((x) => x.id !== start.id && fold(x.name) === fold(form.name));
    if (twin) confirm(t('nameTaken', { name: twin.name }), '', t('saveAnyway'), write);
    else write();
  };
  const safety = <Text variant="small" color="muted">{t('supplementSafety')}</Text>;
  const input = [styles.input, { backgroundColor: c.card, color: c.text }];

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen
        options={{
          title: t(id ? 'editSupplement' : 'newSupplement'),
          headerLeft: () => <Tap onPress={() => unlessEdited(back)} style={styles.cancel}><Text color="accentText">{t('cancel')}</Text></Tap>,
        }}
      />
      <ScrollView ref={page} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: space.l, gap: space.xl }}>
        {!start.state.active && (
          <Card>
            <Text color="muted">{t('pauseBody')}</Text>
            <Button label={t('resumeIt')} kind="secondary" icon="play.fill" onPress={() => unlessEdited(() => leave(() => setActive(start.id, true)))} />
          </Card>
        )}
        <View style={{ gap: space.s }}>
          <TextInput
            ref={nameField}
            defaultValue={before.name}
            onChangeText={(name) => edit({ name })}
            placeholder={t('supplementName')}
            placeholderTextColor={c.muted}
            accessibilityLabel={t('supplementName')}
            autoCorrect={false}
            autoFocus={!id}
            maxLength={80}
            maxFontSizeMultiplier={1.6}
            style={input}
          />
          {tried && !form.name.trim() && <Text variant="small" color="danger">{t('nameMissing')}</Text>}
        </View>
        <Field title={t('amount')}>
          <TextInput
            ref={amountField}
            value={form.amount}
            onChangeText={(amount) => edit({ amount })}
            placeholder={t('amountExample')}
            placeholderTextColor={c.muted}
            accessibilityLabel={t('amountSpoken')}
            keyboardType="decimal-pad"
            maxLength={20}
            maxFontSizeMultiplier={1.6}
            style={input}
          />
          {tried && !amountOk && <Text variant="small" color="danger">{t('amountInvalid')}</Text>}
          <Chips>
            {unitChoices(before.unit).map((unit) => <Chip key={unit} label={unitText(unit)} spoken={`${t('whichUnit')}: ${unitSpoken(unit)}`} mark="✓" on={form.unit === unit} onPress={() => chooseUnit(unit)} />)}
          </Chips>
          {tried && !unitOk && <Text variant="small" color="danger">{t('pickUnit')}</Text>}
        </Field>
        {!id && safety}
        <Field title={t('whenTaken')}>
          <Chips>
            {TIMES.map((time) => <Chip key={time} label={t(TIME_NAME[time])} icon={TIME_ICON[time]} on={form.time === time} onPress={() => edit({ time })} />)}
          </Chips>
        </Field>
        <View onLayout={(e) => { daysAt.current = e.nativeEvent.layout.y; }}>
          <Field title={t('howOften')}>
            <Chips>
              {FREQUENCIES.map((f) => <Chip key={f} label={t(FREQUENCY_NAME[f])} mark="✓" on={form.frequency === f} onPress={() => edit({ frequency: f })} />)}
            </Chips>
            {form.frequency === 'weekdays' && (
              <Chips>
                {WEEK.map((d) => (
                  <Chip
                    key={d}
                    label={dayName(d)}
                    spoken={longDay((d + 6) % 7)}
                    mark="✓"
                    on={form.days.includes(d)}
                    onPress={() => edit({ days: form.days.includes(d) ? form.days.filter((x) => x !== d) : [...form.days, d] })}
                  />
                ))}
              </Chips>
            )}
            {tried && !daysOk && <Text variant="small" color="danger">{t('pickDays')}</Text>}
            {form.frequency === 'every_x_days' && (
              <Stepper label={t('everyDaysLabel')} value={String(form.every)} onStep={(by) => edit({ every: Math.min(EVERY[1], Math.max(EVERY[0], form.every + by)) })} />
            )}
          </Field>
        </View>
        {!more ? (
          <Tap onPress={() => setMore(true)} accessibilityState={{ expanded: false }} style={[styles.more, { backgroundColor: c.card }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text>{t('more')}</Text>
              <Text variant="small" color="muted">{[t('stock'), t('formLabel'), t('notes')].join(', ')}</Text>
            </View>
            <Icon name="chevron.down" size={14} color="muted" />
          </Tap>
        ) : (
          <>
            <Field title={t('stock')}>
              <View style={[styles.withUnit, { backgroundColor: c.card }]}>
                <TextInput
                  ref={stockField}
                  value={form.stock}
                  onChangeText={(text) => {
                    setStockTyped(true);
                    setUnitLost(false);
                    edit({ stock: text });
                  }}
                  placeholder={t('optionalField')}
                  placeholderTextColor={c.muted}
                  accessibilityLabel={`${t('stock')} ${form.unit ? unitSpoken(form.unit) : ''}`}
                  keyboardType="decimal-pad"
                  maxLength={12}
                  maxFontSizeMultiplier={1.6}
                  style={[styles.bare, { color: c.text }]}
                />
                {form.unit && <Text color="muted">{unitText(form.unit)}</Text>}
              </View>
              {tried && !stockOk && <Text variant="small" color="danger">{t('stockInvalid')}</Text>}
              {unitLost && <Text variant="small" color="warn">{t('unitChanged')}</Text>}
              <StockHint rest={stock} dose={dose} unit={form.unit} />
              <Text variant="small" color="muted">{t('stockHint')}</Text>
            </Field>
            {id && !!doseOf(start) && (
              <Button label={t('refill')} kind="secondary" icon="plus" onPress={() => unlessEdited(() => router.replace({ pathname: '/supplement/refill', params: { id } }))} />
            )}
            <Field title={t('formLabel')}>
              <Chips>
                {FORMS.map((f) => <Chip key={f} label={t(FORM_NAME[f])} mark="✓" on={form.form === f} onPress={() => edit({ form: form.form === f ? null : f })} />)}
              </Chips>
            </Field>
            <TextInput
              defaultValue={before.notes}
              onChangeText={(notes) => edit({ notes })}
              placeholder={t('supplementNotes')}
              placeholderTextColor={c.muted}
              accessibilityLabel={t('supplementNotes')}
              multiline
              maxLength={500}
              maxFontSizeMultiplier={1.6}
              style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
            />
          </>
        )}
        {id && start.state.active && (
          <View style={{ gap: space.s }}>
            <Button label={t('pauseIt')} kind="secondary" icon="pause.fill" onPress={() => unlessEdited(() => leave(() => setActive(start.id, false)))} />
            <Text variant="small" color="muted">{t('pauseBody')}</Text>
          </View>
        )}
        {id && safety}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: keyboard ? space.m : insets.bottom + space.m, marginBottom: keyboard ?? 0, borderTopColor: c.line }]}>
        <Button label={t('save')} disabled={!ready} onPress={save} />
      </View>
    </View>
  );
}

function Field({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.s }}>
      <Text variant="label" color="muted" accessibilityRole="header" style={{ marginLeft: space.l }}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  cancel: { minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s },
  input: { minHeight: 52, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, paddingVertical: space.m, fontSize: 17 },
  withUnit: { flexDirection: 'row', alignItems: 'center', gap: space.s, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l },
  bare: { flex: 1, minHeight: 52, fontSize: 17, padding: 0 },
  more: { flexDirection: 'row', alignItems: 'center', gap: space.m, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, paddingVertical: space.m, minHeight: 52 },
  footer: { padding: space.l, borderTopWidth: StyleSheet.hairlineWidth },
});
