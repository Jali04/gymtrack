// Übungen im laufenden Training verbinden, tauschen und in die Vorlage übernehmen.
import { entryType, exerciseType, findExercise, findExercises } from './exercises';
import { isStarted } from './exercise-edit';
import { detectedMuscles, groupShares, ownMuscles } from './muscles';
import type { Exercise, Library, Template, Workout, WorkoutEntry, WorkoutSet } from './types';
import { blankSet, dropLoneSupersets, isEmpty, setHasData, uid } from './workout';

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

/** Auch ein schon getipptes Gewicht soll nicht verschwinden. */
export const hasValue = (s: WorkoutSet) => setHasData(s) || !isEmpty(s.weight);
const isWork = (s: WorkoutSet) => (s.type ?? 'N') === 'N';

/** So viele Arbeitssätze, wie bei der getauschten Übung noch offen sind. */
export function openSetsFor(lib: Library, old: WorkoutEntry, next: WorkoutEntry): WorkoutEntry {
  const type = entryType(lib, next);
  if (entryType(lib, old) !== type) return next;
  const work = next.sets.filter(isWork).length;
  const open = Math.max(1, old.sets.filter((s) => isWork(s) && !setHasData(s)).length);
  // Nach einer Pause oder im Deload sind weniger Sätze Absicht.
  const count = next.eased ? Math.min(open, work) : open;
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
    const kept = isStarted(e);
    // Zweimal getauscht: Dran gewesen wäre immer noch die erste.
    const insteadOf = (!kept && e.insteadOf) || (e.isCustom ? undefined : e.exId);
    const fresh = { ...next, ...(supersetGroup && { supersetGroup }), ...(insteadOf && { insteadOf }) };
    return kept ? [{ ...ungrouped(e), sets: e.sets.filter(hasValue) }, fresh] : [fresh];
  });

/** Übungen vom selben Typ für dieselben Muskeln, die ähnlichsten zuerst. Lieber keine als eine, die etwas anderes trainiert. */
export function similarExercises(lib: Library, exercise: Exercise, max = 5): Exercise[] {
  const muscles = (x: Exercise) => groupShares(lib, ownMuscles(lib, x) ?? detectedMuscles(lib, x));
  const own = muscles(exercise);
  const enough = Object.values(own).reduce((sum, share) => sum + share, 0) / 2;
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
    .filter(({ fits, score }) => fits && score >= enough)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ x }) => x);
}

export interface TemplateChange {
  exerciseIds: string[];
  targets: Template['targets'];
  added: Exercise[];
  replaced: { from: Exercise; to: Exercise }[];
}

/**
 * Die Übungen der Vorlage mit dem, was im Training neu, getauscht oder in anderer Reihenfolge
 * dran war. Heute Ausgelassenes bleibt drin, hinter der Übung, nach der es in der Vorlage steht.
 * null, wenn es nichts vorzuschlagen gibt.
 */
export function templateFromWorkout(lib: Library, template: Template, workout: Workout): TemplateChange | null {
  const old = template.exerciseIds;
  if (new Set(old).size < old.length) return null;
  const entries = workout.exercises.filter((e) => !e.isCustom && findExercise(lib, e.exId));
  const ids = new Set(entries.map((e) => e.exId!));
  const find = (id: string) => findExercise(lib, id)!;

  const targets = { ...template.targets };
  const replaced: TemplateChange['replaced'] = [];
  const skipped = new Set<string>();
  for (const { exId, insteadOf } of entries) {
    if (!insteadOf || old.includes(exId!)) continue;
    // Angefangen und dann gewechselt: Das war nur heute so.
    if (ids.has(insteadOf)) skipped.add(exId!);
    else if (!old.includes(insteadOf)) continue;
    else if (!findExercise(lib, insteadOf) || replaced.some((x) => x.from.id === insteadOf)) skipped.add(exId!);
    else replaced.push({ from: find(insteadOf), to: find(exId!) });
  }
  // Dieselbe Aufgabe in der Vorlage, also an derselben Stelle und mit demselben Ziel.
  const planned = old.map((id) => replaced.find((x) => x.from.id === id)?.to.id ?? id);
  for (const { from, to } of replaced) {
    if (targets[from.id] && exerciseType(lib, from) === exerciseType(lib, to)) targets[to.id] = targets[from.id];
    delete targets[from.id];
  }

  const done = [...ids].filter((id) => !skipped.has(id));
  const added = done.filter((id) => !planned.includes(id));
  // Ein Supersatz verschiebt Übungen. Das ist kein Wunsch für die Vorlage.
  const order = workout.exercises.some((e) => e.supersetGroup) ? planned.filter((id) => done.includes(id)).concat(added) : done;
  const exerciseIds = [...order];
  planned.forEach((id, i) => {
    if (!order.includes(id)) exerciseIds.splice(i ? exerciseIds.indexOf(planned[i - 1]) + 1 : 0, 0, id);
  });
  if (exerciseIds.join() === old.join()) return null;
  return { exerciseIds, targets: Object.keys(targets).length ? targets : null, added: added.map(find), replaced };
}
