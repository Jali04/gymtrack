// Fortschritt: Woche, Kurven je Übung, Muskeln und Rekorde. Alles wird aus dem Verlauf berechnet, gespeichert wird nichts.
import { absenceOn, absencesOf, currentBreak, dayKey, dayTime, daysBetween, inComeback, isGym, lastDay, shiftDay, started } from './ease';
import { entryDomain, entryName, entryType, findExercise, fold, isArchived, isAssisted, isBodyweight, RUN_NAMES } from './exercises';
import { parseDuration, runTimeText } from './format';
import { MUSCLE_GROUPS, type MuscleShares } from './muscle-data';
import { detectedMuscles, groupShares, ownMuscles } from './muscles';
import type { Library, Workout, WorkoutEntry, WorkoutSet } from './types';
import { best, comparable, mobilityOf, recordIn, setHasData, wasEased, workSets, type Best, type Mobility, type PersonalRecord } from './workout';

const DAY_MS = 86_400_000;

/** Arbeitssatz mit Werten */
export const isWork = (s: WorkoutSet) => s.type !== 'W' && setHasData(s);
const oldestFirst = (lib: Library) => [...lib.workouts].sort((a, b) => started(a) - started(b));

/* ---- Wochen ---- */

export interface Week {
  /** Montag, 0 Uhr */
  start: number;
  workouts: number;
  sets: number;
  mobility: Mobility;
  /** Krank an einem Tag oder Urlaub und Deload an mindestens drei */
  paused: boolean;
}

const AWAY_DAYS = 3;

/** Montag der Woche, `back` Wochen davor */
export function weekStart(now: number, back = 0): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7) - back * 7).getTime();
}

const within = (lib: Library, from: number, to: number) => lib.workouts.filter((w) => started(w) >= from && started(w) < to);

/** Schon ein Krankheitstag reicht: Niemand soll krank trainieren, um seine Serie zu retten. */
function isPaused(lib: Library, monday: number): boolean {
  const first = dayKey(monday);
  const away = Array.from({ length: 7 }, (_, i) => absenceOn(lib, shiftDay(first, i))).filter((a) => a !== null);
  return away.length >= AWAY_DAYS || away.some((a) => a.mode === 'sick');
}

/** Die letzten Wochen, die laufende steht am Ende. */
export const recentWeeks = (lib: Library, now: number, count = 8): Week[] =>
  Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    const start = weekStart(now, back);
    const week = within(lib, start, weekStart(now, back - 1));
    return {
      start,
      workouts: week.filter((w) => isGym(lib, w)).length,
      sets: week.reduce((sum, w) => sum + workSets(lib, w), 0),
      mobility: mobilityOf(lib, week),
      paused: isPaused(lib, start),
    };
  });

/** Wie in der Web-App: 1 bis 14, ohne Einstellung 3. */
export function weeklyGoal(lib: Library): number {
  const goal = Number(lib.profile.settings.weeklyGoal);
  return goal >= 1 ? Math.min(14, Math.round(goal)) : 3;
}

/**
 * Wochen in Folge mit erreichtem Ziel. Krank, Urlaub und Deload unterbrechen die
 * Serie nicht, zählen aber auch nicht mit. Die laufende Woche zählt, sobald das Ziel erreicht ist.
 */
export function weekStreak(lib: Library, now: number): number {
  const goal = weeklyGoal(lib);
  const counts = new Map<number, number>();
  for (const w of lib.workouts) {
    if (isGym(lib, w)) counts.set(weekStart(started(w)), (counts.get(weekStart(started(w))) ?? 0) + 1);
  }
  const first = Math.min(...counts.keys());
  let streak = 0;
  for (let back = 0; weekStart(now, back) >= first; back++) {
    const start = weekStart(now, back);
    if ((counts.get(start) ?? 0) >= goal) streak++;
    else if (back > 0 && !isPaused(lib, start)) break;
  }
  return streak;
}

/* ---- Kurve je Übung ---- */

/**
 * Was die Kurve zeigt: geschätztes Maximum, bei langen Sätzen Gewicht × Wiederholungen,
 * sonst Wiederholungen, Zusatzgewicht, Sekunden, Kilometer oder Minuten.
 */
export type Metric = 'e1rm' | 'weight' | 'load' | 'reps' | 'added' | 'secs' | 'km' | 'minutes';

export interface Point {
  time: number;
  workoutId: string;
  value: number;
  /** Bewusst leichter trainiert: Der Punkt ist blass und zählt nicht für den Trend. */
  eased: boolean;
  sets: WorkoutSet[];
}

export interface Curve {
  exId: string;
  metric: Metric;
  /** Ein Punkt je Training, älteste zuerst */
  points: Point[];
  /** Auch Trainings, die zur Messgröße nicht passen: ohne Zusatzgewicht, wenn die Kurve es zeigt, oder umgekehrt */
  all: Point[];
}

interface Done {
  workout: Workout;
  entry: WorkoutEntry;
}

/** Ab so vielen Wiederholungen sagt ein geschätztes Maximum nichts mehr. */
const LONG_SET = 10;
/** So viele Trainings bestimmen, was die Kurve zeigt. */
const RECENT = 5;

const num = (v: unknown) => Number(v) || 0;
const top = (values: number[]) => Math.max(0, ...values);
export const secondsOf = (s: WorkoutSet) => parseDuration(runTimeText(String(s.time ?? '')) ?? '') ?? 0;

const heaviest = (sets: WorkoutSet[]) => top(sets.filter((s) => num(s.reps) > 0).map((s) => num(s.weight)));

const VALUE: Record<Metric, (sets: WorkoutSet[]) => number> = {
  e1rm: (sets) => best(sets, true).e1rm,
  load: (sets) => top(sets.map((s) => num(s.weight) * num(s.reps))),
  reps: (sets) => top(sets.filter((s) => !num(s.weight)).map((s) => num(s.reps))),
  weight: heaviest,
  added: heaviest,
  secs: (sets) => top(sets.map((s) => num(s.secs))),
  km: (sets) => sets.reduce((sum, s) => sum + num(s.km), 0),
  minutes: (sets) => sets.reduce((sum, s) => sum + secondsOf(s), 0) / 60,
};

const mostly = <T>(items: T[], test: (x: T) => boolean) => items.filter(test).length * 2 > items.length;

/** null: Bei Übungen mit Unterstützung und beim Dehnen gibt es kein Besser oder Schlechter. */
function metricOf(lib: Library, done: Done[]): Metric | null {
  const { entry } = done[done.length - 1];
  // Es zählt, wie jemand jetzt trainiert, nicht wie vor einem Jahr.
  const sets = done.slice(-RECENT).map((d) => d.entry.sets.filter(isWork));
  switch (entryType(lib, entry)) {
    case 'stretch':
      return null;
    case 'isometric':
    case 'time':
      return 'secs';
    case 'cardio':
      return mostly(sets, (x) => VALUE.km(x) > 0) ? 'km' : 'minutes';
    default: {
      if (isAssisted(lib, entry)) return null;
      // Beim Körpergewicht zeigt die Kurve, womit zuletzt trainiert wurde. Sonst wurde das Gewicht wohl nur vergessen.
      if (isBodyweight(lib, entry)) return VALUE.added(sets[sets.length - 1]) > 0 ? 'added' : 'reps';
      if (!sets.some((x) => VALUE.added(x) > 0)) return 'reps';
      return mostly(sets.flat().filter((s) => num(s.weight) > 0), (s) => num(s.reps) > LONG_SET) ? 'load' : 'e1rm';
    }
  }
}

/** Alle Trainings je Übung, älteste zuerst. Freie Übungen ohne Kennung und Mobility fehlen. */
function doneByExercise(lib: Library): Map<string, Done[]> {
  const out = new Map<string, Done[]>();
  for (const workout of oldestFirst(lib)) {
    for (const entry of workout.exercises) {
      if (!entry.exId || entry.isCustom || !entry.sets.some(isWork) || entryDomain(lib, entry, workout) === 'mobility') continue;
      const list = out.get(entry.exId) ?? [];
      list.push({ workout, entry });
      out.set(entry.exId, list);
    }
  }
  return out;
}

function curveOf(lib: Library, exId: string, history: Done[]): Curve | null {
  // Wurde der Typ der Übung geändert, passen nur die Trainings mit dem heutigen zusammen.
  const type = entryType(lib, history[history.length - 1].entry);
  const done = history.filter((d) => entryType(lib, d.entry) === type);
  const metric = metricOf(lib, done);
  if (!metric) return null;
  const all = perWorkout(done).map(({ workout, sets, entries }): Point => ({
    time: started(workout), workoutId: workout.id, value: VALUE[metric](sets), sets, eased: entries.some((entry) => wasEased(lib, { workout, entry })),
  }));
  const points = all.filter((p) => p.value > 0);
  return points.length ? { exId, metric, points, all } : null;
}

/** Dieselben Trainings mit dem schwersten Gewicht. null, wenn die Kurve es schon zeigt oder keins im Spiel ist. */
export function weightCurve(curve: Curve): Curve | null {
  if (curve.metric !== 'e1rm' && curve.metric !== 'load') return null;
  const all = curve.all.map((p) => ({ ...p, value: VALUE.weight(p.sets) }));
  const points = all.filter((p) => p.value > 0);
  return points.length ? { ...curve, metric: 'weight', points, all } : null;
}

/** Steht die Übung zweimal im selben Training, zählt das als einmal. */
function perWorkout(done: Done[]) {
  const out = new Map<string, { workout: Workout; entries: WorkoutEntry[]; sets: WorkoutSet[] }>();
  for (const { workout, entry } of done) {
    const one = out.get(workout.id) ?? { workout, entries: [], sets: [] };
    one.entries.push(entry);
    one.sets.push(...entry.sets.filter(isWork));
    out.set(workout.id, one);
  }
  return [...out.values()];
}

/** Kurven aller Übungen, zuletzt trainierte zuerst. Gelöschte und archivierte stehen nur noch im Verlauf. */
export const curves = (lib: Library): Curve[] =>
  [...doneByExercise(lib)]
    .filter(([exId]) => findExercise(lib, exId) && !isArchived(lib, exId))
    .map(([exId, done]) => curveOf(lib, exId, done))
    .filter((c) => c !== null)
    .sort((a, b) => b.points[b.points.length - 1].time - a.points[a.points.length - 1].time);

export interface ExerciseBest {
  kind: 'weight' | 'e1rm' | 'reps' | 'secs' | 'km' | 'minutes' | 'pace';
  /** kg, Wiederholungen, Sekunden, Kilometer, Minuten oder Sekunden je Kilometer */
  value: number;
  /** Der Satz dahinter, zum Beispiel 100 kg × 5 */
  set: WorkoutSet;
  time: number;
}

/** Kürzere Läufe sagen über das Tempo nichts aus. */
const PACE_FROM_KM = 1;
/** Sekunden je Kilometer beim Laufen. Der Weltrekord liegt bei gut 2:10, darunter war es ein Auto oder ein Tippfehler. */
const PACE_LIMIT = 130;

export interface ExerciseProgress {
  curve: Curve | null;
  bests: ExerciseBest[];
  /** Neueste zuerst */
  done: Done[];
}

export function exerciseProgress(lib: Library, exId: string): ExerciseProgress {
  const done = doneByExercise(lib).get(exId) ?? [];
  if (!done.length) return { curve: null, bests: [], done: [] };
  const { entry } = done[done.length - 1];
  const type = entryType(lib, entry);
  const sets = done
    .filter((d) => entryType(lib, d.entry) === type)
    .flatMap(({ workout, entry: e }) => e.sets.filter(isWork).map((set) => ({ set, time: started(workout) })));
  // Bei Gleichstand gilt der Tag, an dem es zum ersten Mal gelang.
  const highest = (kind: ExerciseBest['kind'], valueOf: (s: WorkoutSet) => number): ExerciseBest[] => {
    let found: ExerciseBest | null = null;
    for (const { set, time } of sets) {
      const value = valueOf(set);
      if (value > (found?.value ?? 0)) found = { kind, value, set, time };
    }
    return found ? [found] : [];
  };
  const limit = RUN_NAMES.includes(fold(entryName(lib, entry))) ? PACE_LIMIT : 1;
  const pace = () => highest('pace', (s) => (num(s.km) >= PACE_FROM_KM && secondsOf(s) >= num(s.km) * limit ? num(s.km) / secondsOf(s) : 0))
    .map((b) => ({ ...b, value: Math.round(1 / b.value) }));
  const bests = (): ExerciseBest[] => {
    if (type === 'stretch' || isAssisted(lib, entry)) return [];
    if (type === 'isometric' || type === 'time') return highest('secs', (s) => num(s.secs));
    if (type === 'cardio') return [...highest('km', (s) => num(s.km)), ...pace(), ...highest('minutes', (s) => secondsOf(s) / 60)];
    const weight = highest('weight', (s) => num(s.weight));
    const reps = highest('reps', (s) => (num(s.weight) ? 0 : num(s.reps)));
    if (isBodyweight(lib, entry)) return [...weight, ...reps];
    return weight.length ? [...weight, ...highest('e1rm', (s) => VALUE.e1rm([s]))] : reps;
  };
  return { curve: curveOf(lib, exId, done), bests: bests(), done: [...done].reverse() };
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const CHANGE_FROM = 6;

/**
 * Veränderung in Prozent: die ersten drei vollen Trainings gegen die letzten drei,
 * jeweils das mittlere. null, solange es zu wenige sind oder Prozente nichts sagen.
 */
export function change(metric: Metric, points: Point[]): number | null {
  const full = points.filter((p) => !p.eased).map((p) => p.value);
  if (full.length < CHANGE_FROM || metric === 'added' || metric === 'load' || metric === 'weight') return null;
  const before = median(full.slice(0, 3));
  return ((median(full.slice(-3)) - before) / before) * 100;
}

/* ---- Rekorde ---- */

export interface RecordEvent extends PersonalRecord {
  exId: string;
  workoutId: string;
  time: number;
  /** Bestwert davor */
  before: number;
}

/** Jede Verbesserung des Bestwerts, neueste zuerst. Der erste Wert einer Übung ist keiner. */
export function recordEvents(lib: Library): RecordEvent[] {
  const events: RecordEvent[] = [];
  for (const [exId, done] of doneByExercise(lib)) {
    let sofar: Best = { weight: 0, e1rm: 0, reps: 0 };
    for (const { workout, entries, sets } of perWorkout(done.filter((d) => entryType(lib, d.entry) === 'strength' && !isAssisted(lib, d.entry)))) {
      const before = comparable(sofar, isBodyweight(lib, entries[0]));
      const found = recordIn(sets, before, entryName(lib, entries[0]));
      if (found && before) events.push({ ...found, exId, workoutId: workout.id, time: started(workout), before: before[found.kind] });
      const now = best(sets, true);
      sofar = { weight: Math.max(sofar.weight, now.weight), e1rm: Math.max(sofar.e1rm, now.e1rm), reps: Math.max(sofar.reps, now.reps) };
    }
  }
  return events.sort((a, b) => b.time - a.time);
}

/* ---- Muskeln ---- */

export type Level = 'none' | 'low' | 'solid' | 'high' | 'veryHigh';

/** Grobe Orientierung für Arbeitssätze je Woche */
export const levelOf = (sets: number): Level =>
  sets <= 0 ? 'none' : sets < 5 ? 'low' : sets < 10 ? 'solid' : sets <= 20 ? 'high' : 'veryHigh';

/** Arbeiten bei vielen Übungen mit, ohne dass es in den Sätzen steht: Wenig Sätze sind hier kein Hinweis. */
export const HELPERS = ['forearms', 'adductors', 'lower_back', 'delts_front'];

export function sharesOf(lib: Library, entry: WorkoutEntry): MuscleShares {
  const ex = entry.isCustom ? undefined : findExercise(lib, entry.exId);
  if (ex) return groupShares(lib, ownMuscles(lib, ex) ?? detectedMuscles(lib, ex));
  return groupShares(lib, detectedMuscles(lib, { name: (entry.isCustom ? entry.customName : entry.exName) ?? '', category: entry.customCategory ?? '' }));
}

/** Arbeitssätze je Muskelgruppe. Nebenmuskeln zählen halb, Halteübungen wie Planks zählen mit. */
export function muscleSets(lib: Library, workouts: Workout[]): MuscleShares {
  const out: MuscleShares = {};
  for (const w of workouts) {
    for (const e of w.exercises) {
      if (!['strength', 'isometric'].includes(entryType(lib, e)) || entryDomain(lib, e, w) === 'mobility') continue;
      const sets = e.sets.filter(isWork).length;
      for (const [id, share] of Object.entries(sharesOf(lib, e))) out[id] = (out[id] ?? 0) + sets * share;
    }
  }
  return out;
}

const NORMAL_WEEKS = 4;
const LOOK_BACK_WEEKS = 8;
/** Angefangen am Montag oder Dienstag gilt noch als ganze Woche. */
const FULL_WEEK_DAYS = 2;

export interface MuscleWeek {
  /** Sätze je Woche im Schnitt, alle Gruppen, meiste zuerst */
  groups: { id: string; sets: number; level: Level }[];
  /** So viele abgeschlossene Wochen stecken im Schnitt. 0 = nur die laufende Woche. */
  weeks: number;
}

/**
 * Schnitt der letzten vier normalen Wochen. Wochen mit Pause, Deload, leichterem Einstieg
 * oder ganz ohne Training zählen nicht. Unter zwei solchen Wochen gilt die laufende.
 */
export function musclesPerWeek(lib: Library, now: number): MuscleWeek {
  // Wer mitten in der Woche angefangen hat, hatte keine ganze erste Woche.
  const first = Math.min(...lib.workouts.map(started).filter((time) => time > 0));
  const begin = weekStart(first + (7 - FULL_WEEK_DAYS) * DAY_MS);
  const normal = Array.from({ length: LOOK_BACK_WEEKS }, (_, i) => i + 1)
    .filter((back) => weekStart(now, back) >= begin)
    .filter((back) => !isPaused(lib, weekStart(now, back)))
    .map((back) => within(lib, weekStart(now, back), weekStart(now, back - 1)))
    .filter((week) => week.some((w) => isGym(lib, w)) && !week.some((workout) => workout.exercises.some((entry) => wasEased(lib, { workout, entry }))))
    .slice(0, NORMAL_WEEKS);
  const weeks = normal.length < 2 ? 0 : normal.length;
  const sums = muscleSets(lib, weeks ? normal.flat() : within(lib, weekStart(now), weekStart(now, -1)));
  const groups = MUSCLE_GROUPS.map(({ id }) => {
    const sets = Math.round(((sums[id] ?? 0) / Math.max(1, weeks)) * 2) / 2;
    return { id, sets, level: levelOf(sets) };
  });
  return { weeks, groups: groups.sort((a, b) => b.sets - a.sets) };
}

/* ---- Hinweise ---- */

const PAUSE_MS = 14 * DAY_MS;
/** So lange nicht gemacht: Dann fängt man bei der Übung neu an. */
const OWN_PAUSE_MS = 21 * DAY_MS;
const STUCK_MS = 28 * DAY_MS;
const STUCK_WORKOUTS = 4;
const MAX_STUCK = 3;
/** Kleinere Unterschiede sind Rundung. */
const BETTER = 1.001;

/** Krank, im Urlaub, im Deload oder gerade erst zurück: Dann sind schwächere Werte normal. */
const isEasingIn = (lib: Library, now: number) =>
  !!absenceOn(lib, dayKey(now)) || inComeback(lib, now) || !!currentBreak(lib, { id: '', date: now, startTime: now, exercises: [] });

const backAfter = (gap: number, times: number[]) => times.findLast((time, i) => i > 0 && time - times[i - 1] >= gap) ?? 0;

/** Mit diesen Einträgen beginnt der Vergleich neu, ab dem Tag nach dem Ende. */
function endOf(lib: Library, modes: string[], fromDays: number, begunBy = Infinity): number {
  const ends = absencesOf(lib)
    .filter((a) => modes.includes(a.mode) && dayTime(a.from) <= begunBy && daysBetween(a.from, lastDay(a)) + 1 >= fromDays)
    .map((a) => dayTime(lastDay(a)));
  return Math.max(0, ...ends);
}

/** Ab wann Werte vergleichbar sind: nach der letzten Trainingspause, Krankheit oder dem Wiedereinstieg mit Claude */
function comparableSince(lib: Library, now: number): number {
  const times = oldestFirst(lib).filter((w) => isGym(lib, w)).map(started);
  return Math.max(
    backAfter(PAUSE_MS, times), endOf(lib, ['sick'], 3, now), endOf(lib, ['vacation', 'travel'], 7, now),
    num(lib.profile.weekStatus.comeback?.startedAt),
  );
}

function freshPoints(curve: Curve, since: number): Point[] {
  const full = curve.all.filter((p) => !p.eased && p.time >= since);
  const back = backAfter(OWN_PAUSE_MS, full.map((p) => p.time));
  return full.filter((p) => p.time >= back);
}

const LARGE = ['chest', 'lats', 'upper_back', 'quads', 'hamstrings', 'glutes'];
const FEW_SETS = 3;
const MANY_SETS = 8;
/** Kommen mehr Sätze keinem Muskel zu, ist der Vergleich nichts wert. */
const MAX_UNKNOWN = 0.2;

export interface Neglected {
  id: string;
  sets: number;
  /** Zum Vergleich der am meisten trainierte große Muskel */
  most: { id: string; sets: number };
}

/** Ein großer Muskel, der über mindestens drei Wochen kaum dran war, während andere viel bekommen. */
export function neglectedMuscle(lib: Library, now: number, { groups, weeks }: MuscleWeek): Neglected | null {
  if (weeks < 3 || isEasingIn(lib, now)) return null;
  const large = groups.filter((g) => LARGE.includes(g.id));
  const [most, least] = [large[0], large[large.length - 1]];
  if (!most || most.sets < MANY_SETS || least.sets >= FEW_SETS) return null;
  const entries = within(lib, weekStart(now, LOOK_BACK_WEEKS), now)
    .flatMap((w) => w.exercises.filter((e) => entryType(lib, e) === 'strength' && entryDomain(lib, e, w) !== 'mobility'));
  const count = (list: WorkoutEntry[]) => list.reduce((n, e) => n + e.sets.filter(isWork).length, 0);
  if (count(entries.filter((e) => !Object.keys(sharesOf(lib, e)).length)) > count(entries) * MAX_UNKNOWN) return null;
  return { id: least.id, sets: least.sets, most: { id: most.id, sets: most.sets } };
}

export interface Stuck {
  exId: string;
  /** Volle Trainings ohne neuen Bestwert */
  workouts: number;
  weeks: number;
}

/** So viel wie dieser Satz ging noch nie: mehr Gewicht, oder bei mindestens so viel Gewicht mehr geschafft. */
const isNewBest = (s: WorkoutSet, earlier: WorkoutSet[]) => {
  const amount = (x: WorkoutSet) => num(x.reps) || num(x.secs);
  return !earlier.some((x) => num(x.weight) >= num(s.weight) && amount(x) >= amount(s));
};

/** Übungen, die seit vier Wochen und vier vollen Trainings nicht besser wurden. */
export function stuckExercises(lib: Library, now: number, all = curves(lib)): Stuck[] {
  if (isEasingIn(lib, now)) return [];
  const since = comparableSince(lib, now);
  return all.flatMap((curve) => {
    if (curve.metric === 'km' || curve.metric === 'minutes') return [];
    const points = freshPoints(curve, since);
    const last = points[points.length - 1];
    if (!last || now - last.time >= PAUSE_MS) return [];
    let [better, peak] = [points[0], points[0].value];
    const earlier: WorkoutSet[] = [];
    for (const p of points) {
      if (p.value > peak * BETTER || p.sets.some((s) => isNewBest(s, earlier))) better = p;
      peak = Math.max(peak, p.value);
      earlier.push(...p.sets);
    }
    const workouts = points.filter((p) => p.time > better.time).length;
    if (workouts < STUCK_WORKOUTS || last.time - better.time < STUCK_MS) return [];
    return [{ exId: curve.exId, workouts, weeks: Math.floor((last.time - better.time) / (7 * DAY_MS)) }];
  }).sort((a, b) => b.weeks - a.weeks).slice(0, MAX_STUCK);
}

const DROP = 0.95;
const DROP_WINDOW_MS = 42 * DAY_MS;

/**
 * Mindestens zwei Übungen lagen zweimal hintereinander 5 % unter dem Besten der letzten
 * sechs Wochen. Nur mit geschätztem Maximum aus Sätzen bis 10 Wiederholungen: Alles andere
 * sinkt auch, wenn jemand mit mehr Gewicht oder anderen Wiederholungen trainiert.
 */
export function needsDeload(lib: Library, now: number, all = curves(lib)): boolean {
  if (isEasingIn(lib, now)) return false;
  const since = comparableSince(lib, now);
  const rested = endOf(lib, ['deload'], 1);
  return all.filter((curve) => {
    if (curve.metric !== 'e1rm') return false;
    const points = freshPoints(curve, since)
      .map((p) => ({ ...p, short: VALUE.e1rm(p.sets.filter((s) => num(s.reps) <= LONG_SET)) }))
      .filter((p) => p.value > 0 && p.short >= p.value);
    const recent = points.slice(-2);
    const last = recent[1];
    if (!last || now - last.time >= PAUSE_MS || recent[0].time <= rested) return false;
    const before = top(points.slice(0, -2).filter((p) => last.time - p.time <= DROP_WINDOW_MS).map((p) => p.value));
    return recent.every((p) => p.value <= before * DROP);
  }).length >= 2;
}
