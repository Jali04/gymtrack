// „Deine Wochen“: was in den letzten zwölf Wochen gearbeitet hat. Gespeichert wird nichts, alles kommt aus dem Verlauf.
import { started } from './ease';
import { weekGlow, type Glows } from './glow';
import { awayIn, weekStart } from './progress';
import type { AbsenceMode, Library, Workout } from './types';

export interface FilmWeek {
  /** Montag, 0 Uhr */
  start: number;
  workouts: number;
  glows: Glows;
  /** Krank an einem Tag, Urlaub oder Deload an mindestens drei: Die Woche zählt nicht als verpasst. */
  away: AbsenceMode | null;
}

const WEEKS = 12;

/** Höchstens zwölf Wochen, die laufende am Ende. Vor dem ersten Training gibt es keine. */
export function filmWeeks(lib: Library, now: number): FilmWeek[] {
  if (!lib.workouts.length) return [];
  const first = weekStart(lib.workouts.reduce((min, w) => Math.min(min, started(w)), Infinity));
  return Array.from({ length: WEEKS }, (_, i) => weekStart(now, WEEKS - 1 - i))
    .filter((start) => start >= first)
    .map((start) => {
      const end = weekStart(start, -1);
      const workouts = lib.workouts.filter((w) => started(w) >= start && started(w) < end);
      return { start, workouts: workouts.length, glows: weekGlow({ ...lib, workouts }, start), away: awayIn(lib, start) };
    });
}

/**
 * In wie vielen möglichen Wochen trainiert wurde. Wochen mit Pause zählen nirgends mit, und die laufende
 * erst, wenn schon trainiert ist. null bei weniger als zwei Wochen: Darüber sagt der Satz nichts.
 */
export function possibleWeeks(weeks: FilmWeek[]): { trained: number; possible: number } | null {
  const possible = weeks.filter((w, i) => !w.away && (w.workouts > 0 || i < weeks.length - 1));
  return possible.length < 2 ? null : { trained: possible.filter((w) => w.workouts > 0).length, possible: possible.length };
}

const BREAK_MS = 14 * 86_400_000;

/** Das erste Training nach mindestens zwei Wochen ohne eins */
export function isReturn(lib: Library, workout: Workout): boolean {
  const last = lib.workouts.reduce((max, w) => (w.id !== workout.id && started(w) < started(workout) ? Math.max(max, started(w)) : max), 0);
  return last > 0 && started(workout) - last >= BREAK_MS;
}
