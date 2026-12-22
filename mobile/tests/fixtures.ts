import { emptyLibrary } from '../src/core/exercises';
import type { Library, Workout, WorkoutSet } from '../src/core/types';

export const DAY = 86_400_000;
export const NOW = Date.UTC(2026, 11, 22, 18);

export const strength = (weight: number, reps: number, extra: Partial<WorkoutSet> = {}): WorkoutSet => ({
  type: 'N', weight, reps, rpe: null, done: true, ...extra,
});

export function workout(patch: Partial<Workout> & { daysAgo?: number } = {}): Workout {
  const { daysAgo = 0, ...rest } = patch;
  const start = NOW - daysAgo * DAY;
  return { id: `w${daysAgo}`, date: start, startTime: start, exercises: [], ...rest };
}

export function library(patch: Partial<Library> = {}): Library {
  return { ...emptyLibrary(), ...patch };
}
