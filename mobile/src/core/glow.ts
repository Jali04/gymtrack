// Was die Muskelfigur zum Leuchten bringt, und der beste Moment eines Trainings.
// Alles wird aus dem Verlauf berechnet, gespeichert wird nichts.
import { started } from './ease';
import { entryDomain, entryName, entryType, isAssisted, isBodyweight, templateExercises } from './exercises';
import { MUSCLE_GROUPS } from './muscle-data';
import { isWork, levelOf, muscleSets, secondsOf, sharesOf, weekStart } from './progress';
import type { Library, Template, Workout, WorkoutEntry, WorkoutSet } from './types';
import { bestOf, fullEntries, isCalm, previousBest, recordIn, wasEased, type PersonalRecord } from './workout';

export type Glow = 'low' | 'solid' | 'high';
export type Glows = Record<string, Glow>;

/** Meiste Sätze zuerst, bei Gleichstand in der gewohnten Reihenfolge */
const ranked = (sets: Record<string, number>): string[] =>
  MUSCLE_GROUPS.map((g) => g.id).filter((id) => sets[id] > 0).sort((a, b) => sets[b] - sets[a]);

const glows = (sets: Record<string, number>, levelFor: (n: number) => Glow): Glows =>
  Object.fromEntries(ranked(sets).map((id) => [id, levelFor(sets[id])]));

/** Ein einzelnes Training: Drei Sätze für einen Muskel sind solide, sechs viel. Die Stufen der Woche wären hier zu streng. */
export const workoutGlow = (lib: Library, workout: Workout): Glows =>
  glows(muscleSets(lib, [workout]), (n) => (n < 3 ? 'low' : n < 6 ? 'solid' : 'high'));

/** Seit Montag. Über 20 Sätze leuchtet nichts stärker: Mehr ist nicht immer besser. */
export function weekGlow(lib: Library, now: number): Glows {
  const [from, to] = [weekStart(now), weekStart(now, -1)];
  return glows(muscleSets(lib, lib.workouts.filter((w) => started(w) >= from && started(w) < to)), (n) => {
    const level = levelOf(n);
    return level === 'low' || level === 'solid' ? level : 'high';
  });
}

/** Hauptmuskeln einer Vorlage, die mit den meisten Übungen zuerst. */
export function dueMuscles(lib: Library, template: Template): string[] {
  const counts: Record<string, number> = {};
  for (const { id: exId } of templateExercises(lib, template)) {
    const entry = { exId, sets: [] };
    if (!['strength', 'isometric'].includes(entryType(lib, entry))) continue;
    for (const [id, share] of Object.entries(sharesOf(lib, entry))) if (share >= 1) counts[id] = (counts[id] ?? 0) + 1;
  }
  return ranked(counts);
}

/* ---- Rekord im laufenden Training ---- */

/**
 * Dieser Satz bleibt golden: abgehakt, als Rekord vermerkt und wirklich gehoben, nicht nur geschätzt.
 * Wer krank ist oder bewusst leichter trainiert, wird nicht angefeuert.
 */
export function goldenSets(lib: Library, current: Workout, entry: WorkoutEntry): boolean[] {
  if (!entry.sets.some((s) => s.done && s.pr) || isCalm(lib, current)) return entry.sets.map(() => false);
  const before = previousBest(lib, current, entry);
  return entry.sets.map((s) => {
    if (!s.done || !s.pr || !before) return false;
    const earlier = entry.sets.filter((x) => x !== s && x.done && Number(x.doneAt) < Number(s.doneAt));
    return (recordIn([s], bestOf(before, earlier), '')?.kind ?? 'e1rm') !== 'e1rm';
  });
}

/* ---- Bester Moment ---- */

export type Moment =
  | { kind: 'record'; record: PersonalRecord; before: number; more: number }
  /** Besser als beim letzten Mal. `weight`: dasselbe Gewicht bei mehr Wiederholungen oder längerem Halten */
  | { kind: 'better'; name: string; metric: 'weight' | 'reps' | 'secs' | 'km'; before: number; now: number; weight?: number; date: number };

const num = (v: unknown) => Number(v) || 0;

/** Schwerster Satz, bei gleichem Gewicht der mit den meisten Wiederholungen oder Sekunden */
const topSet = (sets: WorkoutSet[], amount: 'reps' | 'secs') =>
  sets.filter(isWork).reduce<WorkoutSet | null>((top, s) =>
    (!top || num(s.weight) > num(top.weight) || (num(s.weight) === num(top.weight) && num(s[amount]) > num(top[amount])) ? s : top), null);

const strength = (s: WorkoutSet) => num(s.weight) * (1 + num(s.reps) / 30);
/** Umrechnen von lbs ist keine Verbesserung. */
const STEP_KG = 0.05;

type Better = Extract<Moment, { kind: 'better' }>;

/** Derselbe Übungstyp, dieselbe Messgröße, beide Male mit voller Last. null, wenn es nicht besser war: Das zeigt die App nicht. */
function betterThanLast(lib: Library, workout: Workout, entry: WorkoutEntry): Better | null {
  if (entry.isCustom || entryDomain(lib, entry, workout) === 'mobility' || isAssisted(lib, entry) || wasEased(lib, { workout, entry })) return null;
  const last = fullEntries(lib, workout, entry).find((p) => started(p.workout) < started(workout));
  if (!last || wasEased(lib, last)) return null;
  const base = { kind: 'better' as const, name: entryName(lib, entry), date: started(last.workout) };
  const type = entryType(lib, entry);
  if (type === 'cardio') {
    const km = (e: WorkoutEntry) => Math.round(e.sets.filter(isWork).reduce((sum, s) => sum + num(s.km), 0) * 100) / 100;
    const [before, now] = [km(last.entry), km(entry)];
    // Ohne Zeit könnte es auch nur vergessen worden sein.
    return before > 0 && now >= before + 0.1 && entry.sets.some((s) => secondsOf(s) > 0) ? { ...base, metric: 'km', before, now } : null;
  }
  if (type === 'stretch') return null;
  const amount = type === 'strength' ? 'reps' : 'secs';
  const [then, today] = [topSet(last.entry.sets, amount), topSet(entry.sets, amount)];
  if (!then || !today) return null;
  const [w0, w1] = [num(then.weight), num(today.weight)];
  if (Math.abs(w1 - w0) <= STEP_KG) {
    return num(today[amount]) > num(then[amount])
      ? { ...base, metric: amount, before: num(then[amount]), now: num(today[amount]), ...(w1 > 0 && { weight: w1 }) } : null;
  }
  // Mehr Gewicht zählt nur, wenn dafür nicht viel weniger ging. Beim Körpergewicht fehlt sonst wohl nur eine Angabe.
  return amount === 'reps' && w0 > 0 && w1 > w0 && (isBodyweight(lib, entry) ? num(today.reps) >= num(then.reps) : strength(today) > strength(then))
    ? { ...base, metric: 'weight', before: w0, now: w1 } : null;
}

const gain = ({ before, now }: { before: number; now: number }) => now / before;

/** Ein echter Rekord, sonst die größte Verbesserung gegenüber dem letzten Mal. Geschätzte Rekorde stehen nur in der Liste. */
export function bestMoment(lib: Library, workout: Workout): Moment | null {
  const records = workout.exercises.flatMap((entry) => {
    const best = previousBest(lib, workout, entry);
    const record = recordIn(entry.sets, best, entryName(lib, entry));
    return best && record && record.kind !== 'e1rm' ? [{ record, before: best[record.kind], now: record.value }] : [];
  }).sort((a, b) => gain(b) - gain(a));
  if (records.length) return { kind: 'record', record: records[0].record, before: records[0].before, more: records.length - 1 };
  return workout.exercises.flatMap((entry) => betterThanLast(lib, workout, entry) ?? []).sort((a, b) => gain(b) - gain(a))[0] ?? null;
}
