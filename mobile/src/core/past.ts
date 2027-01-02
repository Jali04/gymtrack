// Gespeicherte Trainings nachträglich ändern.
import { started } from './ease';
import { same } from './edits';
import { entryName, entryType, findExercise, workoutDomain } from './exercises';
import type { Library, Workout, WorkoutEntry, WorkoutSet } from './types';
import { bestOf, dropLoneSupersets, easedAtEnd, entryHasData, previousBest, recordIn, setHasData, uid } from './workout';

/** Zum Bearbeiten braucht jede Übung und jeder Satz eine feste Kennung. */
export const withKeys = (w: Workout): Workout => ({
  ...w,
  exercises: w.exercises.map((e) => ({ ...e, key: uid(), sets: e.sets.map((s) => ({ ...s, key: uid() })) })),
});

const withoutKeys = ({ key: _key, ...e }: WorkoutEntry): WorkoutEntry => ({ ...e, sets: e.sets.map(({ key: _setKey, ...s }) => s) });
const isIn = <T>(list: T[], x: T) => list.some((y) => same(y, x));

/** Das eine Training, das neu dazugekommen ist. Kommen mehrere auf einmal, hat sie niemand gerade eben eingetragen. */
export function addedWorkout(before: Workout[], after: Workout[]): Workout | null {
  const known = new Set(before.map((w) => w.id));
  const added = after.filter((w) => !known.has(w.id));
  return added.length === 1 ? added[0] : null;
}

export const minutesOf = (w: Workout) =>
  w.endTime ? Math.max(1, Math.round((w.endTime - w.startTime) / 60000)) : null;

const MAX_MINUTES = 24 * 60;

/** Neue Dauer in Minuten. null, wenn das keine sinnvolle Dauer ist. */
export function withMinutes(w: Workout, text: string): Workout | null {
  const minutes = /^\d+$/.test(text.trim()) ? Number(text) : 0;
  return minutes >= 1 && minutes <= MAX_MINUTES ? { ...w, endTime: started(w) + minutes * 60_000 } : null;
}

/** Übungen, die neu sind oder geändert wurden */
export const changedEntries = (before: Workout, draft: Workout): WorkoutEntry[] =>
  draft.exercises.map(withoutKeys).filter((e) => !isIn(before.exercises, e));

function editedEntry(lib: Library, before: Workout, draft: Workout, e: WorkoutEntry): WorkoutEntry | null {
  if (isIn(before.exercises, e)) return e;
  const old = before.exercises.filter((x) => (e.isCustom ? x.customName === e.customName : x.exId === e.exId));
  const oldSets = old.flatMap((x) => x.sets);
  // Was schon vorher ohne Werte dastand, bleibt. Nur neue und geleerte Sätze fallen weg.
  const sets = e.sets.filter((s) => setHasData(s) || isIn(oldSets, s));
  // Ein neuer, leer gebliebener Satz ist keine Änderung.
  if (isIn(before.exercises, { ...e, sets })) return { ...e, sets };
  // Stand die Übung schon vorher leer da, bleibt sie, zum Beispiel mit einer neuen Notiz.
  if (!entryHasData({ ...e, sets })) return old.length && !old.some(entryHasData) ? { ...e, sets } : null;
  const known = e.isCustom ? undefined : findExercise(lib, e.exId);
  const next: WorkoutEntry = {
    ...e, sets,
    // Bei einer gelöschten Übung wäre der Typ nur geraten.
    ...(known || e.isCustom ? { exType: entryType(lib, e) } : {}),
    ...(known ? { exName: known.name } : {}),
  };
  // Rekorde gelten für die Werte, mit denen sie entstanden sind: nur geänderte Sätze neu bewerten.
  const best = previousBest(lib, draft, next);
  const rated = (s: WorkoutSet, k: number) =>
    !isIn(oldSets, s) && !s.pr && recordIn([s], best && bestOf(best, sets.slice(0, k)), entryName(lib, next)) ? { ...s, pr: true } : s;
  // Doch schwerer trainiert als vorgegeben? Dann zählt es als neuer Stand.
  const eased = same(sets, oldSets) || !next.eased ? {} : easedAtEnd(lib, draft, next);
  return { ...next, ...eased, sets: sets.map(rated) };
}

/** Der Stand zum Speichern. Was nicht geändert wurde, bleibt genau, wie es war. */
export function editedWorkout(lib: Library, before: Workout, draft: Workout): Workout {
  const kept = draft.exercises.flatMap((e) => editedEntry(lib, before, draft, withoutKeys(e)) ?? []);
  const exercises = kept.length < draft.exercises.length ? dropLoneSupersets(kept) : kept;
  // Die Dauer steht im Ende, der Beginn bleibt.
  const base = draft.endTime === before.endTime ? before : { ...before, endTime: draft.endTime };
  if (same(exercises, before.exercises)) return base;
  const next = { ...base, exercises };
  return { ...next, domain: workoutDomain(lib, next) };
}
