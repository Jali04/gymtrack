// Gespeicherte Trainings nachträglich ändern.
import { same } from './edits';
import { entryName, entryType, findExercise, workoutDomain } from './exercises';
import type { Library, Workout, WorkoutEntry, WorkoutSet } from './types';
import { bestOf, entryHasData, previousBest, recordIn, setHasData, uid } from './workout';

/** Zum Bearbeiten braucht jede Übung und jeder Satz eine feste Kennung. */
export const withKeys = (w: Workout): Workout => ({
  ...w,
  exercises: w.exercises.map((e) => ({ ...e, key: uid(), sets: e.sets.map((s) => ({ ...s, key: uid() })) })),
});

const withoutKeys = ({ key: _key, ...e }: WorkoutEntry): WorkoutEntry => ({ ...e, sets: e.sets.map(({ key: _setKey, ...s }) => s) });

/** Rekorde gelten für die Werte, mit denen sie entstanden sind: nach einer Änderung neu bestimmen. */
function withRecords(lib: Library, workout: Workout, entry: WorkoutEntry): WorkoutSet[] {
  const before = previousBest(lib, workout, entry);
  return entry.sets.map(({ pr: _pr, ...s }, k) =>
    recordIn([s], before && bestOf(before, entry.sets.slice(0, k)), entryName(lib, entry)) ? { ...s, pr: true } : s);
}

/** Der Stand zum Speichern. Was nicht geändert wurde, bleibt genau, wie es war. */
export function editedWorkout(lib: Library, before: Workout, draft: Workout): Workout {
  const exercises = draft.exercises.map(withoutKeys).flatMap((e) => {
    const filled = { ...e, sets: e.sets.filter(setHasData) };
    // Ein neuer, leer gebliebener Satz ist keine Änderung.
    const old = before.exercises.find((x) => same(x, e)) ?? before.exercises.find((x) => same(x, filled));
    if (old) return [old];
    const name = e.isCustom ? undefined : findExercise(lib, e.exId)?.name;
    const next = { ...filled, exType: entryType(lib, e), ...(name ? { exName: name } : {}) };
    return entryHasData(next) ? [{ ...next, sets: withRecords(lib, draft, next) }] : [];
  });
  if (same(exercises, before.exercises)) return before;
  const next = { ...before, exercises };
  return { ...next, domain: workoutDomain(lib, next) };
}
