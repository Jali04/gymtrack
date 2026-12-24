// Übungen im laufenden Training verbinden, tauschen und in die Vorlage übernehmen.
import { entryType, exerciseType, findExercise, findExercises } from './exercises';
import { detectedMuscles, groupShares, ownMuscles } from './muscles';
import type { Exercise, Library, Template, Workout, WorkoutEntry, WorkoutSet } from './types';
import { blankSet, dropLoneSupersets, entryHasData, setHasData, uid } from './workout';

const ungrouped = ({ supersetGroup: _group, ...entry }: WorkoutEntry): WorkoutEntry => entry;

export const partnersOf = (entries: WorkoutEntry[], index: number): WorkoutEntry[] => {
  const group = entries[index]?.supersetGroup;
  return group ? entries.filter((e, i) => i !== index && e.supersetGroup === group) : [];
};

/** Verbindet zwei Übungen. Die zweite rückt direkt hinter die erste oder ans Ende ihres Supersatzes. */
export function linkSuperset(entries: WorkoutEntry[], index: number, partner: number): WorkoutEntry[] {
  const [first, second] = [entries[index], entries[partner]];
  if (!first || !second || first === second) return entries;
  if (first.supersetGroup && first.supersetGroup === second.supersetGroup) return entries;
  const supersetGroup = first.supersetGroup ?? uid();
  const others = entries.filter((e) => e !== second).map((e) => (e === first ? { ...e, supersetGroup } : e));
  const at = others.findLastIndex((e) => e.supersetGroup === supersetGroup) + 1;
  return dropLoneSupersets([...others.slice(0, at), { ...second, supersetGroup }, ...others.slice(at)]);
}

export const unlinkSuperset = (entries: WorkoutEntry[], index: number): WorkoutEntry[] =>
  dropLoneSupersets(entries.map((e, i) => (i === index ? ungrouped(e) : e)));

const isWork = (s: WorkoutSet) => (s.type ?? 'N') === 'N';

/** So viele Arbeitssätze, wie bei der getauschten Übung noch offen sind. */
export function openSetsFor(lib: Library, old: WorkoutEntry, next: WorkoutEntry): WorkoutEntry {
  const type = entryType(lib, next);
  if (entryType(lib, old) !== type) return next;
  const count = Math.max(1, old.sets.filter((s) => isWork(s) && !setHasData(s)).length);
  const work = next.sets.filter(isWork).length;
  let left = count;
  const sets = next.sets.filter((s) => !isWork(s) || left-- > 0);
  const after = sets.findLastIndex(isWork) + 1 || sets.length;
  const missing = Array.from({ length: Math.max(0, count - work) }, () => blankSet(type));
  return { ...next, sets: [...sets.slice(0, after), ...missing, ...sets.slice(after)] };
}

/**
 * Tauscht eine Übung aus, zum Beispiel wenn das Gerät besetzt ist. Was daran schon
 * eingetragen ist, bleibt stehen, die neue kommt dann direkt dahinter.
 */
export const swapEntry = (entries: WorkoutEntry[], index: number, next: WorkoutEntry): WorkoutEntry[] =>
  entries.flatMap((e, i) => {
    if (i !== index) return [e];
    const { supersetGroup } = e;
    const insteadOf = e.isCustom ? undefined : e.exId;
    const fresh = { ...next, ...(supersetGroup && { supersetGroup }), ...(insteadOf && { insteadOf }) };
    return entryHasData(e) ? [{ ...ungrouped(e), sets: e.sets.filter(setHasData) }, fresh] : [fresh];
  });

/** Übungen vom selben Typ, die am meisten dieselben Muskeln treffen, die ähnlichsten zuerst */
export function similarExercises(lib: Library, exercise: Exercise, max = 5): Exercise[] {
  const muscles = (x: Exercise) => groupShares(lib, ownMuscles(lib, x) ?? detectedMuscles(lib, x));
  const own = muscles(exercise);
  const main = Object.keys(own).filter((group) => own[group] >= 1);
  const type = exerciseType(lib, exercise);
  return findExercises(lib, '')
    .filter((x) => x.id !== exercise.id && exerciseType(lib, x) === type)
    .map((x) => {
      const theirs = muscles(x);
      const shared = Object.keys(own).reduce((sum, group) => sum + Math.min(own[group], theirs[group] ?? 0), 0);
      const extra = Object.keys(theirs).filter((group) => !own[group]).reduce((sum, group) => sum + theirs[group], 0);
      return { x, fits: main.some((group) => theirs[group] >= 1), score: shared - extra / 2 };
    })
    .filter(({ fits }) => fits)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ x }) => x);
}

/**
 * Die Übungen der Vorlage mit dem, was im Training neu oder in anderer Reihenfolge dran war.
 * Heute Ausgelassenes bleibt drin, hinter der Übung, nach der es in der Vorlage steht.
 * null, wenn sich nichts geändert hat.
 */
export function templateFromWorkout(lib: Library, template: Template, workout: Workout): { exerciseIds: string[]; added: Exercise[] } | null {
  const planned = template.exerciseIds;
  if (new Set(planned).size < planned.length) return null;
  const done = [...new Set(workout.exercises.flatMap((e) => (!e.isCustom && findExercise(lib, e.exId) ? [e.exId!] : [])))];
  const exerciseIds = [...done];
  planned.forEach((id, i) => {
    if (!done.includes(id)) exerciseIds.splice(i ? exerciseIds.indexOf(planned[i - 1]) + 1 : 0, 0, id);
  });
  if (exerciseIds.join() === planned.join()) return null;
  const added = done.filter((id) => !planned.includes(id));
  // Getauschtes kommt direkt hinter die Übung, für die es da war.
  for (const id of added) {
    const from = workout.exercises.find((e) => e.exId === id)?.insteadOf;
    if (!from || done.includes(from) || !planned.includes(from)) continue;
    exerciseIds.splice(exerciseIds.indexOf(id), 1);
    exerciseIds.splice(exerciseIds.indexOf(from) + 1, 0, id);
  }
  return { exerciseIds, added: added.map((id) => findExercise(lib, id)!) };
}
