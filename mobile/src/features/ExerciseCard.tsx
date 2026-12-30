import { router } from 'expo-router';
import { Fragment, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { partnersOf } from '../core/arrange';
import { plannedByClaude } from '../core/ease';
import { moreWeightHint, setToRate } from '../core/effort';
import { entryName, entryType, findExercise, isAssisted, isBodyweight, isUnilateral, usesPlates } from '../core/exercises';
import { clock, weightText } from '../core/format';
import { goldenSets } from '../core/glow';
import { isRunEntry, openRunSet } from '../core/run';
import type { Library, Workout, WorkoutEntry, WorkoutSet } from '../core/types';
import { entryTarget } from '../core/targets';
import { ghostSet, entryHasData, isEmpty, lastTime } from '../core/workout';
import { haptic } from '../lib/haptics';
import { exerciseName, locale, t } from '../lib/i18n';
import { hasRest, restEnabledOf, restSecFor, useApp, workoutActions } from '../state/store';
import { targetText } from './history';
import { confirm, menu } from '../ui/dialogs';
import { Card, Icon, IconButton, Tap, Text, type IconName } from '../ui/kit';
import { Flash } from '../ui/motion';
import { MoveButtons } from '../ui/MoveButtons';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { toggleSet } from './check-set';
import { intervalText } from './history';
import { toggleHold } from './hold';
import { inputRegistry } from './input-registry';
import { EffortPicker, fieldsFor, ScrollContext, SetRow, type RowSettings } from './SetRow';
import { RunRow } from './RunRow';
import type { ShowMessage } from './Toast';

function easedText({ eased, goal }: WorkoutEntry): string {
  if (!eased) return '';
  if (!goal) return t('easedOpen');
  if (eased.weight) return t(eased.sets < 1 ? 'easedWeightSets' : 'easedWeight', { p: Math.round(eased.weight * 100) });
  return eased.reps ? t(eased.sets < 1 ? 'easedRepsSets' : 'easedReps') : t('easedSets');
}

export function ExerciseCard({
  library, workout, index, isNew, calm, settings, onMessage,
}: { library: Library; workout: Workout; index: number; isNew: boolean; calm: boolean; settings: RowSettings; onMessage: ShowMessage }) {
  const entry = workout.exercises[index];
  const type = entryType(library, entry);
  const name = exerciseName(entryName(library, entry));
  const exercise = entry.isCustom ? undefined : findExercise(library, entry.exId);
  const fields = fieldsFor(type, settings);
  const last = lastTime(library, workout, entry);
  const rest = useApp((s) => restSecFor(s, entry));
  const timer = useApp(restEnabledOf);
  const effort = settings.effort && type === 'strength';
  const toRate = effort ? setToRate(workout) : null;
  // Gefragt wird automatisch nach dem letzten Satz. Von Hand geöffnet oder
  // geschlossen gilt nur, bis der nächste Satz abgehakt ist.
  const auto = toRate?.key ?? null;
  const [manual, setManual] = useState<{ during: string | null; open: string | null } | null>(null);
  const asked = manual?.during === auto ? manual.open : auto;
  const hint = moreWeightHint(library, workout, entry, settings.unit);
  const target = entryTarget(library, workout, entry);
  const claude = workout.normal || entry.isCustom ? null : plannedByClaude(library, entry.exId, workout.startTime);
  const canWarmUp = type === 'strength' && !entry.sets.some((s) => s.type === 'W') &&
    !isBodyweight(library, entry) && !isAssisted(library, entry);

  const removeSet = (k: number) => {
    const set = entry.sets[k];
    haptic.warning();
    // Ein offenes Feld gehört sonst plötzlich zum nachgerückten Satz.
    inputRegistry.close();
    workoutActions.removeSet(index, k);
    if ([set.weight, set.reps, set.km, set.time, set.minutes, set.secs].some((v) => !isEmpty(v))) {
      onMessage(t('setDeleted'), { label: t('undo'), onPress: () => workoutActions.restoreSet(entry.key, k, set) });
    }
  };

  const remove = () => {
    const drop = () => workoutActions.removeExercise(index);
    if (entryHasData(entry)) confirm(t('removeExercise'), t('removeExerciseBody'), t('remove'), drop, true);
    else drop();
  };

  const partners = partnersOf(workout.exercises, index);
  const others = workout.exercises.map((e, i) => ({ e, i })).filter(({ e, i }) => i !== index && !partners.includes(e));
  // Zwei Menüs nacheinander: iOS muss das erste erst schließen.
  const submenu = (...args: Parameters<typeof menu>) => setTimeout(() => menu(...args), 350);
  const chooseSuperset = () => submenu(t('superset'), [
    ...others.map(({ e, i }) => ({
      label: t(e.supersetGroup ? 'supersetTake' : 'supersetPair', { name: exerciseName(entryName(library, e)) }),
      onPress: () => {
        inputRegistry.close();
        haptic.success();
        workoutActions.linkSuperset(index, i);
        onMessage(t('supersetLinked', { name: exerciseName(entryName(library, e)) }));
      },
    })),
    ...(partners.length ? [{
      label: t('supersetEnd'),
      onPress: () => {
        inputRegistry.close();
        haptic.tap();
        workoutActions.unlinkSuperset(index);
        onMessage(t('supersetEnded'));
      },
    }] : []),
  ]);
  const swap = () => {
    inputRegistry.close();
    router.push({ pathname: '/exercises', params: { for: 'swap', key: entry.key } });
  };

  // Beim Verschieben bleibt die Karte unter dem Daumen, die Nachbarn wandern vorbei.
  const card = useRef<ComponentRef<typeof View>>(null);
  const from = useRef<number | null>(null);
  const scrollBy = useContext(ScrollContext);
  const [flashes, setFlashes] = useState(0);
  const move = (by: -1 | 1) => {
    // Felder sind nach Platz gemerkt.
    inputRegistry.close();
    card.current?.measureInWindow((_x, y) => {
      from.current = y;
      workoutActions.moveExercise(index, by);
      setFlashes((n) => n + 1);
      AccessibilityInfo.announceForAccessibility(t('movedTo', { name, i: index + by + 1, n: workout.exercises.length }));
    });
  };
  useLayoutEffect(() => {
    if (from.current == null) return;
    const before = from.current;
    from.current = null;
    card.current?.measureInWindow((_x, y) => scrollBy(y - before));
  }, [index, scrollBy]);

  // Alle Sätze geschafft: Die Karte leuchtet einmal auf.
  const complete = entry.sets.length > 0 && entry.sets.every((s) => s.done);
  const wasComplete = useRef(complete);
  useEffect(() => {
    if (complete && !wasComplete.current) setFlashes((n) => n + 1);
    wasComplete.current = complete;
  }, [complete]);

  const openMenu = () =>
    menu(name, [
      { label: t('noteMenu'), onPress: () => router.push({ pathname: '/note', params: { index } }) },
      { label: t('swapExercise'), onPress: swap },
      ...(workout.exercises.length > 1 ? [{ label: t('supersetMenu'), onPress: chooseSuperset }] : []),
      ...(canWarmUp ? [{ label: t('addWarmup'), onPress: addWarmup }] : []),
      ...(type === 'strength' && usesPlates(library, entry) ? [{ label: t('plates'), onPress: () => router.push({ pathname: '/plates', params: { index } }) }] : []),
      ...(type === 'cardio' || type === 'time' ? [{ label: t('intervals'), onPress: () => router.push({ pathname: '/intervals', params: { index } }) }] : []),
      ...(type === 'stretch' || !timer ? [] : [{ label: `${t('restLength')}: ${hasRest(library, workout, entry) ? clock(rest) : t('off')}`, onPress: () => router.push({ pathname: '/rest', params: { index } }) }]),
      ...(exercise ? [{ label: t('editExercise'), onPress: () => router.push({ pathname: '/exercise/edit', params: { id: exercise.id } }) }] : []),
      { label: t('removeExercise'), onPress: remove, danger: true },
    ]);
  const addWarmup = () => {
    inputRegistry.close();
    const result = workoutActions.addWarmup(index);
    if (result === 'added') haptic.tap();
    else onMessage(t(result === 'noWeight' ? 'warmupNoWeight' : 'warmupTooLight'));
  };

  const golden = goldenSets(library, workout, entry, calm);
  const counts = { N: 0, W: 0, D: 0 };
  return (
    <View ref={card} collapsable={false}>
      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 2 }}>
            {partners.length > 0 && (
              <View style={styles.superset}>
                <Icon name="link" size={13} color="warn" />
                <Text variant="label" color="warn" style={{ flex: 1 }}>{t('supersetNamed', { name: partners.map((e) => exerciseName(entryName(library, e))).join(', ') })}</Text>
              </View>
            )}
            <Text variant="title" accessibilityRole="header">{name}</Text>
            {isUnilateral(library, exercise?.id) && <Text variant="small" color="muted">{t('perSide')}</Text>}
            {!!exercise?.notes && <NoteLine icon="pin.fill" text={t('noteAlwaysShort', { note: exercise.notes })} />}
            {target && <Text variant="small" color="muted">{`${t('target')}: ${targetText(target)}`}</Text>}
            {last && <LastTimeLine text={lastTimeText(last)} />}
            {(claude ? !!(claude.note || entry.goal) : entry.eased && easedText(entry) !== '') && (
              <Text variant="small" color="accentText">
                {claude ? claude.note ?? t('byClaude') : easedText(entry)}
              </Text>
            )}
            {isNew && <Text variant="small" color="accentText">{t('newExerciseHint')}</Text>}
            {hint && (
              <Text variant="small" color="accentText">
                {hint.bodyweight ? t('reachedBodyweight') : hint.weightKg == null
                  ? t(hint.reached ? 'reachedOpen' : 'moreWeightOpen')
                  : t(hint.reached ? 'reached' : 'moreWeight', { weight: `${weightText(hint.weightKg, settings.unit, settings.lang)} ${settings.unit}` })}
              </Text>
            )}
          </View>
          <IconButton icon="ellipsis" label={`${t('more')}: ${name}`} onPress={openMenu} />
        </View>
        {!!entry.note && <DayNote text={t('noteTodayShort', { note: entry.note })} onPress={() => router.push({ pathname: '/note', params: { index } })} />}

        {isRunEntry(library, entry) && <RunRow into={{ workoutId: workout.id, entryKey: entry.key }} open={!entry.sets.length || openRunSet(entry) >= 0} />}
        {entry.sets.length > 0 && (
          <Columns fields={fields} effort={effort} timed={type === 'isometric' || type === 'time' || type === 'stretch'} checkable />
        )}
        {entry.sets.map((set: WorkoutSet, k: number) => {
          const number = ++counts[set.type ?? 'N'];
          const asking = effort && set.type !== 'W' && !!set.key && asked === set.key;
          return (
            <Fragment key={set.key ?? k}>
              <SetRow
                entry={index}
                index={k}
                number={number}
                set={set}
                ghost={ghostSet(entry, k, last)}
                type={type}
                fields={fields}
                effort={effort}
                asking={asking}
                golden={golden[k]}
                onEffort={() => {
                  inputRegistry.close();
                  setManual({ during: auto, open: asking ? null : set.key ?? null });
                }}
                onHold={() => toggleHold(index, k, !!set.holdAt, onMessage)}
                onToggle={() => toggleSet(index, k, onMessage)}
                onRemove={() => removeSet(k)}
              />
              {asking && (
                <EffortPicker
                  entry={index}
                  index={k}
                  set={set}
                  // Gelöscht heißt: nicht gleich wieder fragen.
                  onDone={(cleared) => setManual(cleared ? { during: set.key!, open: null } : null)}
                />
              )}
            </Fragment>
          );
        })}

        <IntervalRows entry={entry} onRemove={(k) => workoutActions.removeIntervals(index, k)} />
        <AddSet name={name} onPress={() => workoutActions.addSet(index, type)}>
          {workout.exercises.length > 1 && <MoveButtons name={name} index={index} count={workout.exercises.length} filled onMove={move} />}
        </AddSet>
        <Flash count={flashes} />
      </Card>
    </View>
  );
}

function NoteLine({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.noteLine}>
      <View style={styles.noteIcon}><Icon name={icon} size={12} color="muted" /></View>
      <Text variant="small" color="muted" numberOfLines={3} style={{ flex: 1 }}>{text}</Text>
    </View>
  );
}

/** Die Notiz nur für dieses Training. Auf einer Fläche, damit sie sich von der dauerhaften abhebt. */
export function DayNote({ text, onPress }: { text: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Tap onPress={onPress} accessibilityLabel={text} accessibilityHint={t('noteMenu')} style={[styles.dayNote, { backgroundColor: c.field }]}>
      <Icon name="pencil" size={13} color="accentText" />
      <Text variant="small" style={{ flex: 1 }}>{text}</Text>
    </Tap>
  );
}

export function Columns({
  fields, effort, timed, checkable,
}: { fields: ReturnType<typeof fieldsFor>; effort: boolean; timed?: boolean; checkable?: boolean }) {
  return (
    <View style={[styles.columns, !checkable && styles.flush]}>
      <View style={{ width: TOUCH }} />
      {fields.map((f) => (
        <Text key={f.key} variant="label" color="muted" maxFontSizeMultiplier={1.3} style={[styles.column, { flex: f.flex ?? 1 }]}>{f.label}</Text>
      ))}
      {timed && <View style={{ width: TOUCH }} />}
      {effort && <Text variant="label" color="muted" numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.effortColumn}>{t('effortColumn')}</Text>}
      {checkable && <View style={{ width: 52 }} />}
    </View>
  );
}

export function IntervalRows({ entry, onRemove }: { entry: WorkoutEntry; onRemove: (k: number) => void }) {
  return entry.hiitSets?.map((done, k) => (
    <View key={k} style={styles.intervals}>
      <Text style={{ flex: 1 }}>{intervalText(done)}</Text>
      <IconButton
        icon="trash.fill"
        label={t('intervalRemove')}
        onPress={() => confirm(t('intervalRemove'), intervalText(done), t('remove'), () => onRemove(k), true)}
      />
    </View>
  ));
}

export function AddSet({ name, onPress, children }: { name: string; onPress: () => void; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={styles.footer}>
      <Tap
        onPress={() => {
          haptic.tap();
          onPress();
        }}
        accessibilityLabel={`${t('addSet')}: ${name}`}
        style={[styles.addSet, { backgroundColor: c.field }]}>
        <Icon name="plus" size={15} />
        <Text variant="headline">{t('addSet')}</Text>
      </Tap>
      {children}
    </View>
  );
}

function LastTimeLine({ text }: { text: string }) {
  return <Text variant="small" color="muted">{text}</Text>;
}

function lastTimeText(last: { date: number; otherDay: string | null }): string {
  const date = new Date(last.date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  const day = last.otherDay == null ? '' : ` ${t('from')} ${last.otherDay || t('freeWorkout')}`;
  return `${t('lastTime')}: ${date}${day}`;
}

export const styles = StyleSheet.create({
  card: { paddingHorizontal: 0, paddingBottom: space.m, gap: 0, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: space.l, paddingRight: space.s, paddingBottom: space.s },
  superset: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  duration: { paddingHorizontal: space.l, paddingBottom: space.s },
  noteLine: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs },
  noteIcon: { paddingTop: 3 },
  dayNote: {
    minHeight: TOUCH, marginHorizontal: space.l, marginBottom: space.m, paddingHorizontal: space.m, paddingVertical: space.s,
    borderRadius: radius.field, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', gap: space.s,
  },
  // Ohne Haken enden Felder und Überschriften bündig mit „+ Satz“.
  flush: { paddingRight: space.l },
  columns: { flexDirection: 'row', gap: space.s, paddingHorizontal: space.s, paddingBottom: space.xs },
  column: { textAlign: 'center' },
  intervals: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, paddingRight: space.s },
  effortColumn: { width: TOUCH, textAlign: 'center' },
  footer: { flexDirection: 'row', gap: space.s, marginHorizontal: space.l, marginTop: space.s },
  addSet: {
    flex: 1, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s,
  },
});
