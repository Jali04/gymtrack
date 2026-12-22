// Eine Satz-Zeile: Satzart, Werte, Haken. Graue Zahlen sind die Werte vom
// letzten Mal; der Haken übernimmt sie, wenn man nichts anderes einträgt.
import { useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';

import { clock, numberText, paceText, parseDuration, parseNum, runTimeText, toKg, weightText, type Lang, type Unit } from '../core/format';
import type { ExType, SetKind, WorkoutSet } from '../core/types';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { workoutActions } from '../state/store';
import { menu } from '../ui/dialogs';
import { Icon, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { ACCESSORY_ID, inputRegistry } from './input-registry';

export interface RowSettings {
  unit: Unit;
  lang: Lang;
  effort: boolean;
  rir: boolean;
}

interface FieldDef {
  key: string;
  label: string;
  keyboard: 'decimal-pad' | 'number-pad' | 'numbers-and-punctuation';
  show: (s: WorkoutSet) => string;
  /** undefined = Eingabe noch nicht lesbar, nichts ändern */
  parse: (text: string, s: WorkoutSet) => Partial<WorkoutSet> | undefined;
}

export function fieldsFor(type: ExType, { unit, lang, effort, rir }: RowSettings): FieldDef[] {
  const empty = (text: string) => !text.trim();
  const number = (key: 'km' | 'minutes', label: string): FieldDef => ({
    key, label, keyboard: 'decimal-pad',
    show: (s) => (s[key] == null ? '' : numberText(Number(s[key]), lang)),
    parse: (text, s) => {
      const value = parseNum(text);
      if (value == null && !empty(text)) return undefined;
      return key === 'km' ? { km: value, pace: paceText(value, s.time) } : { minutes: value };
    },
  });
  const weight: FieldDef = {
    key: 'weight', label: unit, keyboard: 'decimal-pad',
    show: (s) => weightText(s.weight, unit, lang),
    parse: (text) => {
      const value = toKg(text, unit);
      return value == null && !empty(text) ? undefined : { weight: value };
    },
  };
  const reps: FieldDef = {
    key: 'reps', label: t('reps'), keyboard: 'number-pad',
    show: (s) => (s.reps == null ? '' : String(s.reps)),
    parse: (text) => {
      const value = parseNum(text);
      return value == null && !empty(text) ? undefined : { reps: value == null ? null : Math.round(value) };
    },
  };
  const secs = (label: string): FieldDef => ({
    key: 'secs', label, keyboard: 'numbers-and-punctuation',
    show: (s) => (s.secs == null ? '' : clock(Number(s.secs))),
    parse: (text) => {
      const value = empty(text) ? null : parseDuration(text);
      return value == null && !empty(text) ? undefined : { secs: value };
    },
  });
  const time: FieldDef = {
    key: 'time', label: t('time'), keyboard: 'numbers-and-punctuation',
    show: (s) => String(s.time ?? ''),
    parse: (text, s) => {
      const value = runTimeText(text);
      return value == null ? undefined : { time: value, pace: paceText(s.km, value) };
    },
  };
  // Gespeichert wird immer RPE; RIR ist nur eine andere Anzeige (10 − RPE).
  const effortField: FieldDef = {
    key: 'rpe', label: rir ? 'RIR' : 'RPE', keyboard: 'decimal-pad',
    show: (s) => (s.rpe == null ? '' : numberText(rir ? 10 - Number(s.rpe) : Number(s.rpe), lang)),
    parse: (text) => {
      const value = parseNum(text);
      if (value == null) return empty(text) ? { rpe: null } : undefined;
      return { rpe: Math.max(0, Math.min(10, rir ? 10 - value : value)) };
    },
  };
  const extra = effort ? [effortField] : [];
  switch (type) {
    case 'cardio': return [number('km', t('km')), time, ...extra];
    case 'stretch': return [number('minutes', t('minutes'))];
    case 'isometric': return [weight, secs(t('hold')), ...extra];
    case 'time': return [secs(t('duration'))];
    default: return [weight, reps, ...extra];
  }
}

export function SetRow({
  entry, index, number, set, ghost, type, fields, onToggle,
}: {
  entry: number; index: number; number: number; set: WorkoutSet; ghost?: WorkoutSet; type: ExType;
  fields: FieldDef[]; onToggle: () => void;
}) {
  const c = useColors();
  const swipe = useRef<SwipeableMethods>(null);
  const kind: SetKind = set.type ?? 'N';
  const hasKinds = type === 'strength' || type === 'cardio' || type === 'isometric';
  const kindName = { N: t('kindN'), W: t('kindW'), D: t('kindD') }[kind];

  const remove = () => {
    haptic.warning();
    workoutActions.removeSet(entry, index);
  };
  const openMenu = () => {
    const kinds: SetKind[] = hasKinds ? ['N', 'W', 'D'] : [];
    menu(`${t('set')} ${index + 1}`, [
      ...kinds.filter((x) => x !== kind).map((x) => ({
        label: { N: t('kindN'), W: t('kindW'), D: t('kindD') }[x],
        onPress: () => workoutActions.updateSet(entry, index, { type: x }),
      })),
      { label: t('deleteSet'), onPress: remove, danger: true },
    ]);
  };

  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={1.5}
      rightThreshold={60}
      overshootRight={false}
      renderRightActions={() => (
        <Tap onPress={remove} accessibilityLabel={t('deleteSet')} style={[styles.delete, { backgroundColor: c.danger }]}>
          <Icon name="trash.fill" color="bg" />
        </Tap>
      )}>
      <View style={[styles.row, { backgroundColor: set.done ? c.accentSoft : c.card }]}>
        <Tap onPress={openMenu} accessibilityLabel={`${t('set')} ${index + 1}, ${kindName}`} style={styles.kind}>
          <Text variant="headline" color={kind === 'N' ? 'muted' : 'warn'}>
            {kind === 'N' ? number : t(kind === 'W' ? 'warmupShort' : 'dropShort')}
          </Text>
        </Tap>
        {fields.map((f, column) => (
          <Field key={f.key} def={f} column={column} entry={entry} index={index} set={set} ghost={ghost} onToggle={onToggle} />
        ))}
        <Tap
          onPress={onToggle}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!set.done }}
          accessibilityLabel={`${t('set')} ${index + 1} ${t('done')}`}
          style={styles.checkArea}>
          <View style={[styles.check, set.done ? { backgroundColor: c.accent } : { borderWidth: 2, borderColor: c.muted }]}>
            {set.done && <Icon name="checkmark" size={15} color="onAccent" />}
          </View>
        </Tap>
      </View>
    </ReanimatedSwipeable>
  );
}

function Field({
  def, column, entry, index, set, ghost, onToggle,
}: { def: FieldDef; column: number; entry: number; index: number; set: WorkoutSet; ghost?: WorkoutSet; onToggle: () => void }) {
  const c = useColors();
  // Beim Tippen zählt der eigene Text; sonst der gespeicherte Wert ("82," soll nicht zu "82" werden).
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput
      ref={(node) => inputRegistry.set(entry, index, column, node)}
      value={draft ?? def.show(set)}
      placeholder={(ghost && def.key !== 'rpe' && def.show(ghost)) || '–'}
      placeholderTextColor={c.muted}
      keyboardType={def.keyboard}
      inputAccessoryViewID={ACCESSORY_ID}
      returnKeyType="next"
      selectTextOnFocus
      maxLength={8}
      maxFontSizeMultiplier={1.4}
      accessibilityLabel={`${def.label}, ${t('set')} ${index + 1}`}
      onFocus={() => {
        setDraft(def.show(set));
        inputRegistry.focused({ entry, index, column, check: onToggle, done: !!set.done });
      }}
      onChangeText={(text) => {
        setDraft(text);
        const patch = def.parse(text, set);
        if (patch) workoutActions.updateSet(entry, index, patch);
      }}
      onBlur={() => setDraft(null)}
      onSubmitEditing={() => inputRegistry.next()}
      style={[styles.input, { backgroundColor: set.done ? 'transparent' : c.field, color: c.text }]}
    />
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 54, paddingHorizontal: space.s },
  kind: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1, minWidth: 0, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', textAlign: 'center',
    fontSize: 19, fontWeight: '600', fontVariant: ['tabular-nums'], padding: 0,
  },
  checkArea: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  check: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  delete: { width: 76, alignItems: 'center', justifyContent: 'center' },
});
