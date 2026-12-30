// Anstrengung als "wie viele Wiederholungen wären noch gegangen". Gespeichert
// wird wie in der Web-App RPE, also 10 − übrige Wiederholungen.
import { entryDomain, entryType, isAssisted, isBodyweight, machineOf } from './exercises';
import { entryTarget } from './targets';
import { toKg, type Unit, weightIn } from './format';
import type { Library, Target, Workout, WorkoutEntry, WorkoutSet } from './types';
import { inDeload, pausedSince } from './ease';
import { easeInHint, fullEntries, isOld, isSameDay, lastTime, wasEased } from './workout';

/** 4 steht für "4 oder mehr". */
export const REPS_LEFT = [0, 1, 2, 3, 4] as const;

export const rpeFromLeft = (left: number) => 10 - left;

export function repsLeft(set: WorkoutSet): number | null {
  const rpe = Number(set.rpe);
  return set.rpe == null || !Number.isFinite(rpe) ? null : Math.max(0, 10 - rpe);
}

/** Der zuletzt abgehakte Arbeitssatz, solange seine Anstrengung noch fehlt. */
export function setToRate(workout: Workout): WorkoutSet | null {
  const done = workout.exercises.flatMap((e) => e.sets).filter((s) => s.done && s.doneAt);
  const latest = done.reduce<WorkoutSet | null>((a, b) => (a && a.doneAt! >= b.doneAt! ? a : b), null);
  return latest && (latest.type ?? 'N') === 'N' && latest.rpe == null ? latest : null;
}

/** Schwerstes Arbeitsgewicht und die geringste Reserve dabei. null auch, wenn es für `minReps` schon zu schwer war. */
function reserve(entry: WorkoutEntry, minReps = 0): { weight: number; left: number } | null {
  const work = entry.sets.filter((s) => (s.type ?? 'N') === 'N' && Number(s.weight) > 0 && Number(s.reps) > 0);
  const weight = Math.max(0, ...work.map((s) => Number(s.weight)));
  const top = work.filter((s) => Number(s.weight) === weight);
  const last = top.at(-1);
  // Der letzte Satz ist der schwerste; ohne ihn sagt die Angabe zu wenig.
  if (!last || repsLeft(last) == null || top.some((s) => Number(s.reps) < minReps)) return null;
  return { weight, left: Math.min(...top.map(repsLeft).filter((n) => n != null)) };
}

/** Alle geplanten Sätze mit demselben Gewicht am oberen Ende des Ziels, und keiner bis zum Versagen. */
function reachedTarget(entry: WorkoutEntry, target: Target | null, bodyweight: boolean): { weight: number; left: number } | null {
  if (!target?.repsMax) return null;
  const work = entry.sets.filter((s) => (s.type ?? 'N') === 'N' && Number(s.reps) > 0);
  const weight = Number(work[0]?.weight) || 0;
  const all = work.length >= (target.sets ?? 1) && (weight > 0 || bodyweight) &&
    work.every((s) => Math.abs((Number(s.weight) || 0) - weight) < 0.05 && Number(s.reps) >= target.repsMax!);
  // Wenige schwere Wiederholungen können das Maximum gewesen sein. Das weiß nur, wer es angibt.
  if (work.length && target.repsMax <= 5 && (repsLeft(work.at(-1)!) ?? 0) < 1) return null;
  return all && work.every((s) => (repsLeft(s) ?? 1) > 0) ? { weight, left: 0 } : null;
}

/** Übliche Stufe nach oben. Bei leichten Gewichten hängt sie von den Hanteln ab, dann null. */
function nextWeight(kg: number, unit: Unit): number | null {
  const value = weightIn(kg, unit);
  const [large, medium, big, small] = unit === 'lbs' ? [220, 75, 10, 5] : [100, 35, 5, 2.5];
  if (value < medium) return null;
  // Auf glatte Stufen, auch wenn früher in der anderen Einheit trainiert wurde.
  return toKg(String(Math.floor(value / small) * small + (value >= large ? big : small)), unit);
}

/**
 * War zuletzt noch deutlich Luft, ist es Zeit für mehr Gewicht: einmal
 * mindestens 3 Wiederholungen übrig oder zweimal nacheinander mindestens 2.
 * Ebenso, wenn alle Sätze das obere Ende des Ziels aus der Vorlage erreicht haben.
 */
export function moreWeightHint(lib: Library, current: Workout, entry: WorkoutEntry, unit: Unit): { weightKg: number | null; reached?: true; bodyweight?: true } | null {
  if (entryType(lib, entry) !== 'strength' || isAssisted(lib, entry) || entryDomain(lib, entry, current) === 'mobility') return null;
  // Nach einer Pause und in der Deload-Woche gilt das Gegenteil.
  if (entry.eased || easeInHint(lib, current) || inDeload(lib, current.startTime)) return null;
  const past = fullEntries(lib, current, entry);
  const sameDay = past.filter((p) => isSameDay(p.workout, current));
  const [last, ...earlierOnes] = sameDay.length ? sameDay : past;
  // Nach einer Pause erst einmal wieder auf das alte Gewicht kommen.
  if (!last || wasEased(lib, last) || pausedSince(lib, last.workout.startTime, current.startTime) || isOld(lib, current, entry, lastTime(lib, current, entry))) return null;
  const target = entryTarget(lib, current, entry);
  const reached = reachedTarget(last.entry, target, isBodyweight(lib, entry));
  const now = reached ?? reserve(last.entry, target?.repsMin);
  if (!now) return null;
  const [before] = earlierOnes;
  // Deutlich leichter als sonst war Absicht, zum Beispiel ein Deload ohne Eintrag.
  const usual = Math.max(0, ...earlierOnes.slice(0, 3).flatMap((p) => p.entry.sets).map((s) => (s.type === 'W' ? 0 : Number(s.weight) || 0)));
  if (now.weight < usual * 0.9) return null;
  // Mit dem eigenen Körper gibt es keine nächste Hantel, nur mehr Wiederholungen oder Zusatzgewicht.
  if (reached && !reached.weight) return { weightKg: null, reached: true, bodyweight: true };
  // Am Gewichtsblock ist die nächste Stufe je Maschine anders.
  const next = (kg: number) => (machineOf(lib, entry.exId) === 'stack' ? null : nextWeight(kg, unit));
  if (reached) return { weightKg: next(reached.weight), reached: true };
  if (now.left < 2) return null;
  if (now.left < 3) {
    const earlier = before && reserve(before.entry, target?.repsMin);
    if (!earlier || earlier.left < 2 || Math.abs(earlier.weight - now.weight) > 0.05) return null;
  }
  return { weightKg: next(now.weight) };
}

/** Die erste Kraftübung im Training, die noch nie dran war. Nur sie bekommt einen Hinweis zum Gewicht, sonst stünde er überall. */
export function firstNewExercise(lib: Library, current: Workout): number {
  return current.exercises.findIndex((entry) =>
    entryType(lib, entry) === 'strength' && entryDomain(lib, entry, current) !== 'mobility' && !isBodyweight(lib, entry) && !isAssisted(lib, entry) &&
    // Bis zum letzten Satz, sonst rückt mitten im Tippen alles hoch.
    !(entry.sets.length && entry.sets.every((s) => s.done)) && !lastTime(lib, current, entry));
}
