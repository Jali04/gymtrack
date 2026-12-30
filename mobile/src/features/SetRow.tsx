// Eine Satz-Zeile: Satzart, Werte, Haken. Graue Zahlen sind die Werte vom
// letzten Mal; der Haken übernimmt sie, wenn man nichts anderes einträgt.
import { createContext, useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, TextInput, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';

import { clock, numberText, paceText, parseDuration, parseNum, runTimeText, toKg, weightText, type Lang, type Unit } from '../core/format';
import { REPS_LEFT, repsLeft, rpeFromLeft } from '../core/effort';
import type { ExType, SetKind, WorkoutSet } from '../core/types';
import { getLang, t } from '../lib/i18n';
import { haptic } from '../lib/haptics';
import { workoutActions } from '../state/store';
import { menu } from '../ui/dialogs';
import { Icon, Tap, Text } from '../ui/kit';
import { Pop, Shine, Tint } from '../ui/motion';
import { radius, RECORD, space, TOUCH, useColors } from '../ui/theme';
import { useNow } from '../ui/useNow';
import { inputRegistry, type Measurable } from './input-registry';

export interface RowSettings {
  unit: Unit;
  lang: Lang;
  effort: boolean;
}

interface FieldDef {
  key: string;
  /** Breite im Verhältnis zu den anderen Feldern */
  flex?: number;
  label: string;
  keyboard: 'decimal-pad' | 'number-pad' | 'numbers-and-punctuation';
  show: (s: WorkoutSet) => string;
  /** undefined = Eingabe noch nicht lesbar, nichts ändern */
  parse: (text: string, s: WorkoutSet) => Partial<WorkoutSet> | undefined;
}

export function fieldsFor(type: ExType, { unit, lang }: RowSettings): FieldDef[] {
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
    key: 'weight', flex: 1.25, label: unit, keyboard: 'decimal-pad',
    show: (s) => weightText(s.weight, unit, lang),
    parse: (text) => {
      const value = toKg(text, unit);
      return value == null && !empty(text) ? undefined : { weight: value == null ? null : Math.min(value, 1500) };
    },
  };
  const reps: FieldDef = {
    key: 'reps', label: t('reps'), keyboard: 'number-pad',
    show: (s) => (s.reps == null ? '' : String(s.reps)),
    parse: (text) => {
      const value = parseNum(text);
      return value == null && !empty(text) ? undefined : { reps: value == null ? null : Math.min(Math.round(value), 999) };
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
  switch (type) {
    case 'cardio': return [number('km', t('km')), time];
    case 'stretch': return [number('minutes', t('minutes'))];
    case 'isometric': return [weight, secs(t('hold'))];
    case 'time': return [secs(t('duration'))];
    default: return [weight, reps];
  }
}

/** Wohin die Eingaben gehen: ins laufende Training oder in ein gespeichertes. */
export const SetActions = createContext<Pick<typeof workoutActions, 'updateSet' | 'settleSet'>>(workoutActions);

/** Rollt die Liste um so viele Punkte, ohne Bewegung. */
export const ScrollContext = createContext<(by: number) => void>(() => {});

export function SetRow({
  entry, index, number, set, ghost, type, fields, effort, asking, golden, onEffort, onHold, onToggle, onRemove,
}: {
  entry: number; index: number; number: number; set: WorkoutSet; ghost?: WorkoutSet; type: ExType;
  fields: FieldDef[]; effort: boolean; asking: boolean; onEffort: () => void; onRemove: () => void;
  /** Nur im laufenden Training: Zeit stoppen und abhaken */
  onHold?: () => void; onToggle?: () => void;
  /** Neuer Rekord: Die Zeile schimmert einmal und bleibt golden. */
  golden?: boolean;
}) {
  const c = useColors();
  const { updateSet } = useContext(SetActions);
  const kind: SetKind = set.type ?? 'N';
  const hasKinds = type === 'strength' || type === 'cardio' || type === 'isometric';
  const lang = getLang();
  const left = repsLeft(set);
  const kindName = { N: t('kindN'), W: t('kindW'), D: t('kindD') }[kind];

  const setName = kind === 'N' ? `${t('set')} ${number}` : `${kindName} ${number}`;

  const openMenu = () => {
    const kinds: SetKind[] = hasKinds ? ['N', 'W', 'D'] : [];
    menu(setName, [
      ...kinds.filter((x) => x !== kind).map((x) => ({
        label: { N: t('kindN'), W: t('kindW'), D: t('kindD') }[x],
        onPress: () => updateSet(entry, index, { type: x }),
      })),
      { label: t('deleteSet'), onPress: onRemove, danger: true },
    ]);
  };

  return (
    <ReanimatedSwipeable
      friction={1.5}
      rightThreshold={60}
      overshootRight={false}
      renderRightActions={() => (
        <Tap onPress={onRemove} accessibilityLabel={t('deleteSet')} style={[styles.delete, { backgroundColor: c.danger }]}>
          <Icon name="trash.fill" color="bg" />
        </Tap>
      )}>
      <View style={[styles.row, !onToggle && styles.flush, { backgroundColor: c.card }]}>
        <Tint on={!!set.done && !golden} color={c.accentSoft} />
        <Tint on={!!golden} color={c.goldSoft} />
        <Shine on={!!golden} />
        <Tap onPress={openMenu} accessibilityLabel={[setName, kind === 'N' && kindName, golden && t('record')].filter(Boolean).join(', ')} style={styles.kind}>
          {golden ? <Pop on atStart><Icon name="trophy.fill" size={20} color="gold" /></Pop> : (
            <Text variant="headline" color={kind === 'N' ? 'muted' : 'warn'}>
              {kind === 'N' ? number : t(kind === 'W' ? 'warmupShort' : 'dropShort')}
            </Text>
          )}
        </Tap>
        {fields.map((f, column) => (
          <Field key={f.key} def={f} name={setName} column={column} entry={entry} index={index} set={set} ghost={ghost} />
        ))}
        {onHold && TIMED[type] && <HoldButton set={set} target={holdTarget(ghost, type)} name={setName} onPress={onHold} />}
        {effort && (kind === 'W' ? <View style={styles.effort} /> : (
          <Tap
            onPress={onEffort}
            accessibilityLabel={`${setName}, ${t('effortColumn')}: ${left == null ? t('effortNone') : effortText(left, lang)}`}
            accessibilityState={{ expanded: asking }}
            style={[styles.effort, { backgroundColor: set.done ? 'transparent' : c.field }]}>
            <Text variant="headline" color={left == null ? 'muted' : 'text'} maxFontSizeMultiplier={1.4}>
              {left == null ? '–' : effortText(left, lang)}
            </Text>
          </Tap>
        ))}
        {onToggle && (
          <Tap
            onPress={onToggle}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !!set.done }}
            accessibilityLabel={`${setName} ${t('done')}`}
            style={styles.checkArea}>
            <Pop on={!!set.done} style={[styles.check, set.done ? { backgroundColor: golden ? RECORD : c.accent } : { borderWidth: 2, borderColor: c.muted }]}>
              {set.done && <Icon name="checkmark" size={15} color="onAccent" />}
            </Pop>
          </Tap>
        )}
      </View>
    </ReanimatedSwipeable>
  );
}

function Field({
  def, name, column, entry, index, set, ghost,
}: { def: FieldDef; name: string; column: number; entry: number; index: number; set: WorkoutSet; ghost?: WorkoutSet }) {
  const c = useColors();
  // Beim Tippen zählt der eigene Text; sonst der gespeicherte Wert ("82," soll nicht zu "82" werden).
  const [draft, setDraft] = useState<string | null>(null);
  const running = !!set.holdAt && (def.key === 'secs' || def.key === 'minutes');
  const now = useNow(running);
  const reveal = useContext(RevealContext);
  const { updateSet, settleSet } = useContext(SetActions);
  return (
    <TextInput
      ref={(node) => inputRegistry.set(entry, index, column, node)}
      value={running ? clock((now - set.holdAt!) / 1000) : draft ?? def.show(set)}
      editable={!running}
      placeholder={(ghost && def.show(ghost)) || '–'}
      placeholderTextColor={c.muted}
      keyboardType={def.keyboard}
      // Auf dem iPhone setzt React Native sonst eine zweite Leiste über die Ziffern.
      returnKeyType={Platform.OS === 'ios' && def.keyboard !== 'numbers-and-punctuation' ? undefined : 'next'}
      submitBehavior="submit"
      selectTextOnFocus
      maxLength={8}
      maxFontSizeMultiplier={1.4}
      accessibilityLabel={`${def.label}, ${name}`}
      onFocus={() => {
        setDraft(def.show(set));
        inputRegistry.focused({ entry, index, column });
        // Mit „Weiter“ kann das nächste Feld außerhalb des Bildes liegen.
        inputRegistry.withOpen(reveal);
      }}
      onChangeText={(text) => {
        setDraft(text);
        const patch = def.parse(text, set);
        if (patch) updateSet(entry, index, patch);
      }}
      onBlur={() => {
        inputRegistry.blurred({ entry, index, column });
        setDraft(null);
        settleSet(entry, index);
      }}
      onSubmitEditing={() => inputRegistry.next()}
      style={[styles.input, { flex: def.flex ?? 1, backgroundColor: set.done ? 'transparent' : c.field, color: c.text }]}
    />
  );
}

const effortText = (left: number, lang: Lang) => (left >= 4 ? '4+' : numberText(left, lang));

const TIMED: Partial<Record<ExType, true>> = { isometric: true, time: true, stretch: true };
const holdTarget = (ghost: WorkoutSet | undefined, type: ExType) =>
  type === 'stretch' ? Number(ghost?.minutes) * 60 : Number(ghost?.secs);

/** Startet und stoppt die Zeit. Am Ziel vom letzten Mal vibriert es, die Zeit läuft weiter. */
function HoldButton({ set, target, name, onPress }: { set: WorkoutSet; target: number; name: string; onPress: () => void }) {
  const c = useColors();
  const running = !!set.holdAt;
  const now = useNow(running);
  const reached = running && target > 0 && now - set.holdAt! >= target * 1000;
  useEffect(() => {
    if (reached) haptic.success();
  }, [reached]);
  return (
    <Tap
      onPress={onPress}
      accessibilityLabel={`${name}, ${t(running ? 'stopHold' : 'startHold')}`}
      style={[styles.effort, { backgroundColor: running ? c.accent : set.done ? 'transparent' : c.field }]}>
      <Icon name={running ? 'stop.fill' : 'play.fill'} size={16} color={running ? 'onAccent' : 'text'} />
    </Tap>
  );
}

/** Rollt eine Ansicht ins Bild, falls sie unter der Leiste am unteren Rand läge. */
export const RevealContext = createContext<(view: Measurable) => void>(() => {});

/** So lange zählt kein Tipp: Wer gerade den nächsten Kreis antippen wollte, träfe sonst eine Zahl. */
const GUARD_MS = 300;

/** Frage unter dem Satz, eine Berührung genügt. Nochmal auf den gewählten Wert löscht ihn. */
export function EffortPicker({
  entry, index, set, onDone,
}: { entry: number; index: number; set: WorkoutSet; onDone: (cleared: boolean) => void }) {
  const c = useColors();
  const left = repsLeft(set);
  const reveal = useContext(RevealContext);
  const { updateSet } = useContext(SetActions);
  const view = useRef<ComponentRef<typeof View>>(null);
  const [shownAt] = useState(Date.now);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(t('effortAsk'));
    // Erst nach dem Umbau messen: Gleichzeitig erscheint die Pausenleiste.
    const timer = setTimeout(() => view.current && reveal(view.current), 80);
    return () => clearTimeout(timer);
  }, [reveal]);
  return (
    <View ref={view} collapsable={false} style={[styles.picker, { backgroundColor: c.accentSoft }]}>
      <Text variant="small">{t('effortAsk')}</Text>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        {REPS_LEFT.map((n) => {
          const chosen = left != null && Math.min(4, Math.round(left)) === n;
          return (
            <Tap
              key={n}
              onPress={() => {
                if (Date.now() - shownAt < GUARD_MS) return;
                haptic.tap();
                updateSet(entry, index, { rpe: chosen ? null : rpeFromLeft(n) });
                onDone(chosen);
              }}
              accessibilityLabel={t('effortChoice', { n: n === 4 ? '4+' : n })}
              accessibilityState={{ selected: chosen }}
              style={[styles.choice, { backgroundColor: chosen ? c.accent : c.field }]}>
              <Text variant="headline" color={chosen ? 'onAccent' : 'text'} maxFontSizeMultiplier={1.4}>{n === 4 ? '4+' : n}</Text>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  effort: { width: TOUCH, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  picker: { paddingHorizontal: space.l, paddingTop: space.s, paddingBottom: space.m, gap: space.s },
  choice: { flex: 1, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 54, paddingHorizontal: space.s },
  flush: { paddingRight: space.l },
  kind: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  input: {
    // Im Browser läge die Farbe der Zeile sonst über dem Text.
    position: 'relative',
    minWidth: 0, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', textAlign: 'center',
    fontSize: 19, fontWeight: '600', fontVariant: ['tabular-nums'], padding: 0,
  },
  checkArea: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  check: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  delete: { width: 76, alignItems: 'center', justifyContent: 'center' },
});
