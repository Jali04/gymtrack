// Was die Muskelfigur zum Leuchten bringt, und der beste Moment eines Trainings.
// Alles wird aus dem Verlauf berechnet, gespeichert wird nichts.
import { absenceOn, dayKey, started } from './ease';
import { entryDomain, entryName, entryType, exerciseDomain, isAssisted, isBodyweight, isUnilateral, templateExercises } from './exercises';
import { MUSCLE_GROUPS } from './muscle-data';
import { isWork, levelOf, muscleSets, sharesOf, weekStart, type MuscleWeek } from './progress';
import type { Library, Template, Workout, WorkoutEntry, WorkoutSet } from './types';
import { bestOf, fullEntries, isEntryCalm, isSameDay, pastEntries, previousBest, recordIn, wasEased, type PersonalRecord } from './workout';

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

/** Stufen für eine ganze Woche. Über 20 Sätze leuchtet nichts stärker: Mehr ist nicht immer besser. */
const weekLevel = (n: number): Glow => {
  const level = levelOf(n);
  return level === 'low' || level === 'solid' ? level : 'high';
};

/** Seit Montag */
export function weekGlow(lib: Library, now: number): Glows {
  const [from, to] = [weekStart(now), weekStart(now, -1)];
  return glows(muscleSets(lib, lib.workouts.filter((w) => started(w) >= from && started(w) < to)), weekLevel);
}

/** Dieselben Stufen für den Schnitt, damit beide Figuren im Fortschritt dasselbe Rot meinen. */
export const averageGlow = ({ groups }: Pick<MuscleWeek, 'groups'>): Glows =>
  glows(Object.fromEntries(groups.map((g) => [g.id, g.sets])), weekLevel);

/** Hauptmuskeln einer Vorlage, die mit den meisten Übungen zuerst. */
export function dueMuscles(lib: Library, template: Template): string[] {
  const counts: Record<string, number> = {};
  for (const ex of templateExercises(lib, template)) {
    const entry = { exId: ex.id, sets: [] };
    if (!['strength', 'isometric'].includes(entryType(lib, entry)) || exerciseDomain(lib, ex) === 'mobility') continue;
    for (const [id, share] of Object.entries(sharesOf(lib, entry))) if (share >= 1) counts[id] = (counts[id] ?? 0) + 1;
  }
  return ranked(counts);
}

/* ---- Rekord im laufenden Training ---- */

/**
 * Dieser Satz bleibt golden: abgehakt, als Rekord vermerkt und wirklich gehoben, nicht nur geschätzt.
 * Wer krank ist oder bewusst leichter trainiert, wird nicht angefeuert.
 */
export function goldenSets(lib: Library, current: Workout, entry: WorkoutEntry, calm = isEntryCalm(lib, current, entry)): boolean[] {
  if (!entry.sets.some((s) => s.done && s.pr) || calm || sidesChanged(lib, current, entry)) return entry.sets.map(() => false);
  const before = previousBest(lib, current, entry);
  return entry.sets.map((s) => {
    if (!s.done || !s.pr || !before) return false;
    const sofar = entry.sets.filter((x) => x !== s && x.done && Number(x.doneAt) < Number(s.doneAt));
    return (recordIn([s], bestOf(before, sofar), '')?.kind ?? 'e1rm') !== 'e1rm';
  });
}

/* ---- Bester Moment ---- */

export type Moment =
  /** `added`: Beim Körpergewicht ist es Zusatzgewicht. */
  | { kind: 'record'; record: PersonalRecord; before: number; more: number; added: boolean }
  /** Besser als beim letzten Mal. `weight`: dasselbe Gewicht bei mehr Wiederholungen oder längerem Halten */
  | { kind: 'better'; name: string; metric: 'weight' | 'reps' | 'secs' | 'km'; before: number; now: number; weight?: number; date: number; added: boolean };

const num = (v: unknown) => Number(v) || 0;

/** Steht eine Übung zweimal im Training, zählt sie als eine. */
const merged = (workout: Workout): WorkoutEntry[] => {
  const out = new Map<string, WorkoutEntry>();
  for (const e of workout.exercises) {
    if (!e.exId || e.isCustom) continue;
    const seen = out.get(e.exId);
    out.set(e.exId, seen ? { ...seen, sets: [...seen.sets, ...e.sets] } : e);
  }
  return [...out.values()];
};
const setsIn = (workout: Workout, exId: string | undefined) => merged(workout).find((e) => e.exId === exId)?.sets ?? [];

/** Schwerster Satz, bei gleichem Gewicht der mit den meisten Wiederholungen oder Sekunden */
const topSet = (sets: WorkoutSet[], amount: 'reps' | 'secs') =>
  sets.filter(isWork).reduce<WorkoutSet | null>((top, s) =>
    (!top || num(s.weight) > num(top.weight) || (num(s.weight) === num(top.weight) && num(s[amount]) > num(top[amount])) ? s : top), null);

const strength = (s: WorkoutSet) => num(s.weight) * (1 + num(s.reps) / 30);
/** Umrechnen von lbs ist keine Verbesserung. */
const STEP_KG = 0.05;
/** Weiter als 10 % über dem Längsten der letzten 30 Tage: Solche Sprünge gehen auf Sehnen und Knochen. Die App feiert sie nicht. */
export const MAX_JUMP = 1.1;
export const JUMP_WINDOW_MS = 30 * 86_400_000;

const earlier = (lib: Library, workout: Workout, entry: WorkoutEntry) => pastEntries(lib, workout, entry).filter((p) => started(p.workout) < started(workout));

/**
 * Zuletzt je Seite eingetragen, heute beide zusammen: Das sind mehr Kilos, aber kein Fortschritt.
 * Umgekehrt werden die Zahlen kleiner. Und fehlt die Angabe früher, kann das Training auch aus der Web-App sein, die sie nicht kennt.
 */
const sidesChanged = (lib: Library, workout: Workout, entry: WorkoutEntry, past = earlier(lib, workout, entry)[0]) =>
  past?.entry.unilateral === true && !isUnilateral(lib, entry.exId);

type Better = Extract<Moment, { kind: 'better' }>;

function furtherThanLast(lib: Library, workout: Workout, entry: WorkoutEntry): Better | null {
  const km = (sets: WorkoutSet[]) => Math.round(sets.filter(isWork).reduce((sum, s) => sum + num(s.km), 0) * 100) / 100;
  const past = earlier(lib, workout, entry).filter((p) => started(workout) - started(p.workout) <= JUMP_WINDOW_MS);
  const last = past.find((p) => !['sick', 'deload'].includes(absenceOn(lib, dayKey(started(p.workout)))?.mode ?? '') && !wasEased(lib, p));
  if (!last) return null;
  const [before, now] = [km(setsIn(last.workout, entry.exId)), km(entry.sets)];
  const longest = Math.max(...past.map((p) => km(setsIn(p.workout, entry.exId))));
  if (!before || now < before + 0.1 || now > longest * MAX_JUMP) return null;
  return { kind: 'better', name: entryName(lib, entry), date: started(last.workout), metric: 'km', before, now, added: false };
}

/** Dieselbe Übung und Messgröße, beide Male mit voller Last. null, wenn es nicht besser war: Das zeigt die App nicht. */
function betterThanLast(lib: Library, workout: Workout, entry: WorkoutEntry): Better | null {
  if (entryDomain(lib, entry, workout) === 'mobility' || isAssisted(lib, entry) || wasEased(lib, { workout, entry })) return null;
  const type = entryType(lib, entry);
  if (type === 'cardio') return furtherThanLast(lib, workout, entry);
  if (type === 'stretch') return null;
  // Wie die grauen Zahlen beim Eintragen: Ein schwerer Tag misst sich am letzten schweren, nicht am leichten dazwischen.
  const past = fullEntries(lib, workout, entry).filter((p) => started(p.workout) < started(workout));
  const last = past.find((p) => isSameDay(p.workout, workout)) ?? past[0];
  if (!last || wasEased(lib, last) || sidesChanged(lib, workout, entry, last)) return null;
  const amount = type === 'strength' ? 'reps' : 'secs';
  const [then, today] = [topSet(setsIn(last.workout, entry.exId), amount), topSet(entry.sets, amount)];
  if (!then || !today) return null;
  const bodyweight = isBodyweight(lib, entry);
  const base = { kind: 'better' as const, name: entryName(lib, entry), date: started(last.workout), added: bodyweight };
  const [w0, w1] = [num(then.weight), num(today.weight)];
  if (Math.abs(w1 - w0) <= STEP_KG) {
    return num(today[amount]) > num(then[amount])
      ? { ...base, metric: amount, before: num(then[amount]), now: num(today[amount]), ...(w1 > 0 && { weight: w1 }) } : null;
  }
  // Mehr Gewicht zählt nur, wenn dafür nicht viel weniger ging. Aus Zusatzgewicht und Haltezeit lässt sich kein Maximum schätzen.
  const holds = bodyweight || amount === 'secs' ? num(today[amount]) >= num(then[amount]) : strength(today) > strength(then);
  return w0 > 0 && w1 > w0 && holds ? { ...base, metric: 'weight', before: w0, now: w1 } : null;
}

const gain = ({ before, now }: { before: number; now: number }) => now / before;
/** Prozente sind zwischen Kilos, Wiederholungen und Kilometern nicht vergleichbar. */
const ORDER = ['weight', 'reps', 'secs', 'km'];

/** Ein echter Rekord, sonst die größte Verbesserung gegenüber dem letzten Mal. Geschätzte Rekorde stehen nur in der Liste. */
export function bestMoment(lib: Library, workout: Workout): Moment | null {
  const entries = merged(workout);
  const records = entries.flatMap((entry) => {
    const best = previousBest(lib, workout, entry);
    const record = recordIn(entry.sets, best, entryName(lib, entry));
    if (!best || !record || record.kind === 'e1rm' || sidesChanged(lib, workout, entry)) return [];
    return [{ record, metric: record.kind, before: best[record.kind], now: record.value, added: isBodyweight(lib, entry) }];
  });
  const byRank = (a: { metric: string; before: number; now: number }, b: typeof a) => ORDER.indexOf(a.metric) - ORDER.indexOf(b.metric) || gain(b) - gain(a);
  const [top] = records.sort(byRank);
  if (top) return { kind: 'record', record: top.record, before: top.before, more: records.length - 1, added: top.added };
  return entries.flatMap((entry) => betterThanLast(lib, workout, entry) ?? []).sort(byRank)[0] ?? null;
}
