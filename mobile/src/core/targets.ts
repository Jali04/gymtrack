// Zielwerte einer Vorlage: Sätze und Wiederholungen je Übung, zum Beispiel 3 × 8–12.
import type { Library, Target, Template, Workout, WorkoutEntry } from './types';

export const MAX_SETS = 10;
export const MAX_REPS = 50;

const whole = (v: unknown, max: number) => {
  const n = Math.round(Number(v));
  return n > 0 ? Math.min(n, max) : undefined;
};

/** Lesbar gemachte Zielwerte, null wenn keine da sind. */
export function targetOf(template: Template | undefined, exId: string | undefined): Target | null {
  const raw = exId == null ? undefined : template?.targets?.[exId];
  const sets = whole(raw?.sets, MAX_SETS);
  const a = whole(raw?.repsMin, MAX_REPS);
  const b = whole(raw?.repsMax, MAX_REPS);
  if (!sets && !a && !b) return null;
  const reps = [a ?? b, b ?? a].filter((n) => n !== undefined);
  return { ...(sets ? { sets } : {}), ...(reps.length ? { repsMin: Math.min(...reps), repsMax: Math.max(...reps) } : {}) };
}

export const entryTarget = (lib: Library, workout: Workout, entry: WorkoutEntry): Target | null =>
  entry.isCustom || !workout.templateId ? null : targetOf(lib.templates.find((x) => x.id === workout.templateId), entry.exId);

/** Eine Stufe mehr oder weniger. 0 heißt „kein Ziel“. „Von“ bleibt höchstens so groß wie „bis“. */
export function stepTarget(target: Target | null, field: keyof Target, direction: -1 | 1): Target | null {
  const next = { sets: 0, repsMin: 0, repsMax: 0, ...target };
  next[field] = Math.max(0, Math.min(field === 'sets' ? MAX_SETS : MAX_REPS, next[field] + direction));
  if (field !== 'sets') {
    if (!next[field]) next.repsMin = next.repsMax = 0;
    else if (!next.repsMin || !next.repsMax) next.repsMin = next.repsMax = next[field];
    else if (next.repsMin > next.repsMax) next.repsMin = next.repsMax = next[field];
  }
  const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v > 0)) as Target;
  return Object.keys(kept).length ? kept : null;
}
