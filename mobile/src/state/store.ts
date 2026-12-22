// Zustand der App. Jede Änderung am laufenden Training wird sofort gespeichert.
import { useSyncExternalStore } from 'react';

import { emptyLibrary, entryName, entryType } from '../core/exercises';
import type { Lang, Unit } from '../core/format';
import { clampRest, DEFAULT_REST_SEC, shiftRest, startRest, type RestTimer } from '../core/rest';
import type { ExType, Library, Workout, WorkoutEntry, WorkoutSet } from '../core/types';
import {
  adoptWorkout, bestOf, blankSet, dropLoneSupersets, finishWorkout, markDone, markUndone, nextInSuperset, prepareEntry,
  previousBest, recordIn, setHasData,
  type PersonalRecord,
} from '../core/workout';
import { deviceLang, setLang } from '../lib/i18n';
import { clearRestEnd, scheduleRestEnd } from '../lib/rest-notification';
import { GUEST, storage, type Prefs } from './storage';

export type SyncStatus = 'idle' | 'syncing' | 'failed' | 'consent' | 'expired';

export interface AppState {
  /** Konto-ID oder "guest" */
  scope: string;
  email: string | null;
  library: Library;
  localWorkouts: Workout[];
  current: Workout | null;
  rest: RestTimer | null;
  prefs: Prefs;
  sync: SyncStatus;
  lastSync: number | null;
}

function load(scope: string) {
  return {
    scope,
    library: storage.library(scope) ?? emptyLibrary(),
    localWorkouts: storage.localWorkouts(scope),
    current: storage.current(scope),
    lastSync: storage.lastSync(scope),
  };
}

function initialState(): AppState {
  const prefs = storage.prefs();
  setLang(prefs.lang ?? deviceLang());
  return { ...load(storage.scope()), email: null, rest: storage.rest(), prefs, sync: 'idle' };
}

let state = initialState();
const listeners = new Set<() => void>();

export const getState = () => state;

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => select(state),
    () => select(state),
  );
}

/* ---- Abgeleitete Werte ---- */

let mergedFor: { library: Library; local: Workout[]; result: Library } | null = null;

/** Kontodaten plus Trainings, die nur auf diesem Gerät liegen, neueste zuerst. */
export function fullLibrary(s: AppState): Library {
  if (mergedFor?.library === s.library && mergedFor.local === s.localWorkouts) return mergedFor.result;
  const localIds = new Set(s.localWorkouts.map((w) => w.id));
  const workouts = [...s.localWorkouts, ...s.library.workouts.filter((w) => !localIds.has(w.id))].sort(
    (a, b) => b.startTime - a.startTime,
  );
  const result = { ...s.library, workouts };
  mergedFor = { library: s.library, local: s.localWorkouts, result };
  return result;
}

export const unitOf = (s: AppState): Unit => s.prefs.unit ?? (s.library.profile.settings.unit === 'lbs' ? 'lbs' : 'kg');
export const langOf = (s: AppState): Lang => s.prefs.lang ?? deviceLang();
export const restSecOf = (s: AppState) =>
  clampRest(s.prefs.restSec ?? (Number(s.library.profile.settings.restTimer?.sec) || DEFAULT_REST_SEC));
/** RPE-Spalte: wie eingestellt, sonst sichtbar, wenn früher schon RPE eingetragen wurde. */
export const showsEffort = (s: AppState) =>
  s.prefs.effort ?? s.library.workouts.some((w) => w.exercises.some((e) => e.sets.some((x) => x.rpe != null)));
export const restEnabledOf = (s: AppState) => s.library.profile.settings.restTimer?.enabled !== false;
/** Im Konto erst loslegen, wenn dessen Übungen geladen sind; sonst passen die IDs nicht. */
export const isReady = (s: AppState) => s.scope === GUEST || s.lastSync != null;
export const restSoundOf = (s: AppState) =>
  s.prefs.restSound ?? s.library.profile.settings.restTimer?.sound !== false;

/* ---- Laufendes Training ---- */

function setCurrent(current: Workout | null) {
  storage.saveCurrent(state.scope, current);
  set({ current });
}

function editEntry(index: number, edit: (e: WorkoutEntry) => WorkoutEntry) {
  const { current } = state;
  if (!current?.exercises[index]) return;
  setCurrent({ ...current, exercises: current.exercises.map((e, i) => (i === index ? edit(e) : e)) });
}

export type DoneResult =
  | { kind: 'empty' }
  | { kind: 'done'; next: string | null; record: PersonalRecord | null };

export const workoutActions = {
  /** Startet nur, wenn keins läuft: ein laufendes Training wird nie ersetzt. */
  start(workout: Workout) {
    if (state.current || !isReady(state)) return;
    const library = fullLibrary(state);
    setCurrent({ ...workout, exercises: workout.exercises.map((e) => prepareEntry(library, workout, e)) });
  },

  discard() {
    workoutActions.skipRest();
    setCurrent(null);
  },

  addExercises(entries: WorkoutEntry[]) {
    const { current } = state;
    if (!current) return;
    const library = fullLibrary(state);
    const prepared = entries.map((e) => prepareEntry(library, current, e));
    setCurrent({ ...current, exercises: [...current.exercises, ...prepared] });
  },

  removeExercise(index: number) {
    const { current } = state;
    if (!current) return;
    setCurrent({ ...current, exercises: dropLoneSupersets(current.exercises.filter((_, i) => i !== index)) });
  },

  moveExercise(index: number, by: -1 | 1) {
    const { current } = state;
    const target = index + by;
    if (!current || target < 0 || target >= current.exercises.length) return;
    const exercises = [...current.exercises];
    [exercises[index], exercises[target]] = [exercises[target], exercises[index]];
    setCurrent({ ...current, exercises });
  },

  setNote: (index: number, note: string) => editEntry(index, (e) => ({ ...e, note })),
  setRest: (index: number, sec: number) => editEntry(index, (e) => ({ ...e, restSec: clampRest(sec) })),

  addSet: (index: number, type: ExType) =>
    editEntry(index, (e) => ({ ...e, sets: [...e.sets, blankSet(type, e.sets.at(-1))] })),

  removeSet: (index: number, k: number) =>
    editEntry(index, (e) => ({ ...e, sets: e.sets.filter((_, i) => i !== k) })),

  updateSet: (index: number, k: number, patch: Partial<WorkoutSet>) =>
    editEntry(index, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === k ? { ...s, ...patch } : s)) })),

  /** Hakt ab, startet die Pause und meldet einen Rekord. `filled` enthält übernommene Werte vom letzten Mal. */
  completeSet(index: number, k: number, filled: WorkoutSet): DoneResult {
    const { current } = state;
    const entry = current?.exercises[index];
    if (!current || !entry || !setHasData(filled)) return { kind: 'empty' };

    const library = fullLibrary(state);
    let sets = markDone(entry.sets.map((s, i) => (i === k ? filled : s)), k);

    // Verglichen wird mit früheren Trainings und den schon abgehakten Sätzen von heute.
    const earlier = entry.sets.filter((s, i) => i !== k && s.done);
    const before = previousBest(library, current, entry);
    const record = recordIn([filled], before && bestOf(before, earlier), entryName(library, entry));
    if (record) sets = sets.map((s, i) => (i === k ? { ...s, pr: true } : s));

    editEntry(index, (e) => ({ ...e, sets }));

    const partner = nextInSuperset(current.exercises, index);
    if (partner) return { kind: 'done', next: entryName(library, partner), record };
    // Ein Dropsatz folgt direkt, ohne Pause.
    const rests = restEnabledOf(state) && entryType(library, entry) !== 'stretch' && sets[k + 1]?.type !== 'D';
    if (rests) workoutActions.startRest(entry.restSec ?? restSecOf(state));
    return { kind: 'done', next: null, record };
  },

  uncheckSet: (index: number, k: number) => editEntry(index, (e) => ({ ...e, sets: markUndone(e.sets, k) })),

  finish(keepUnchecked: boolean): Workout | null {
    if (!state.current) return null;
    const done = finishWorkout(fullLibrary(state), state.current, { keepUnchecked });
    workoutActions.skipRest();
    // Erst das fertige Training sichern, dann das laufende entfernen.
    setLocalWorkouts([...state.localWorkouts.filter((w) => w.id !== done.id), done]);
    setCurrent(null);
    return done;
  },

  startRest(sec: number) {
    setRestTimer(startRest(sec));
  },
  shiftRest(delta: number) {
    if (state.rest) setRestTimer(shiftRest(state.rest, delta));
  },
  skipRest() {
    if (state.rest) setRestTimer(null);
  },
  /** Pause ist abgelaufen: Leiste weg, die Mitteilung bleibt. Sie bringt den Ton. */
  endRest() {
    storage.saveRest(null);
    set({ rest: null });
  },
};

function setRestTimer(rest: RestTimer | null) {
  storage.saveRest(rest);
  set({ rest });
  if (rest) void scheduleRestEnd(rest.endAt, restSoundOf(state));
  else void clearRestEnd();
}

/* ---- Einstellungen ---- */

export function updatePrefs(patch: Partial<Prefs>) {
  const prefs = { ...state.prefs, ...patch };
  storage.savePrefs(prefs);
  setLang(prefs.lang ?? deviceLang());
  set({ prefs });
}

/* ---- Konto (benutzt von account.ts) ---- */

export function setLocalWorkouts(localWorkouts: Workout[]) {
  storage.saveLocalWorkouts(state.scope, localWorkouts);
  set({ localWorkouts });
}

/** Erst in die Kontokopie übernehmen, dann aus der Warteschlange nehmen. */
export function markUploaded(ids: Set<string>) {
  if (!ids.size) return;
  const uploaded = state.localWorkouts.filter((w) => ids.has(w.id));
  const others = state.library.workouts.filter((w) => !ids.has(w.id));
  saveLibrary({ ...state.library, workouts: [...others, ...uploaded] }, state.lastSync);
  setLocalWorkouts(state.localWorkouts.filter((w) => !ids.has(w.id)));
}

export function saveLibrary(library: Library, lastSync: number | null) {
  storage.saveLibrary(state.scope, library);
  storage.saveLastSync(state.scope, lastSync);
  set({ library, lastSync });
}

export function setAccount(patch: Pick<Partial<AppState>, 'email' | 'sync'>) {
  set(patch);
}

export function switchScope(scope: string) {
  if (scope === state.scope) return;
  workoutActions.skipRest();
  storage.saveScope(scope);
  set({ ...load(scope), sync: 'idle' });
}

/** Trainings, die ohne Konto entstanden sind. */
export const guestWorkouts = () => (state.scope === GUEST ? [] : storage.localWorkouts(GUEST));

/** Übernimmt sie auf Wunsch ins angemeldete Konto. */
export function adoptGuestWorkouts() {
  const guest = guestWorkouts();
  if (!guest.length || !isReady(state)) return;
  const known = new Set(fullLibrary(state).workouts.map((w) => w.id));
  const adopted = guest.filter((w) => !known.has(w.id)).map((w) => adoptWorkout(w, state.library));
  setLocalWorkouts([...state.localWorkouts, ...adopted]);
  storage.saveLocalWorkouts(GUEST, []);
}
