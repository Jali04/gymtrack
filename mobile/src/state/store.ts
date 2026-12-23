// Zustand der App. Jede Änderung am laufenden Training wird sofort gespeichert.
import { useSyncExternalStore } from 'react';

import { addEdit, applyEdits, mergeItem, same, settleEdit, withSaved, type Edit, type EditableTypes, type EditTable } from '../core/edits';
import { emptyLibrary, entryDomain, entryName, entryType, templateDomain, usesBarbell } from '../core/exercises';
import type { Lang, Unit } from '../core/format';
import { autoRestSec, clampRest, shiftRest, startRest, WEB_DEFAULT_REST_SEC, type RestTimer } from '../core/rest';
import type { ExType, IntervalSet, Library, Program, SetKind, Target, Template, Workout, WorkoutEntry, WorkoutSet } from '../core/types';
import {
  adoptTemplate, adoptWorkout, bestOf, blankSet, dropLoneSupersets, fillFromGhost, finishWorkout, ghostSet, isEmpty, lastTime, markDone,
  markUndone, nextInSuperset, prepareEntry, previousBest, recordIn, heldSec, setHasData, stopHold, uid, valuesAreOld, withoutEffort,
  type PersonalRecord,
} from '../core/workout';
import { equipment, warmupSets } from '../core/loading';
import { deviceLang, setLang, t } from '../lib/i18n';
import { syncRestActivity } from '../lib/rest-activity';
import { clearRestEnd, scheduleRestEnd } from '../lib/rest-notification';
import { GUEST, storage, type Prefs } from './storage';

export type SyncStatus = 'idle' | 'syncing' | 'failed' | 'consent' | 'expired';

export interface AppState {
  /** Konto-ID oder "guest" */
  scope: string;
  email: string | null;
  library: Library;
  localWorkouts: Workout[];
  /** Änderungen, die noch nicht im Konto sind */
  edits: Edit[];
  /** Vorlage, die gerade bearbeitet wird */
  draft: Template | null;
  /** Stand beim Öffnen, null bei einer neuen */
  draftBase: Template | null;
  current: Workout | null;
  rest: RestTimer | null;
  prefs: Prefs;
  sync: SyncStatus;
  lastSync: number | null;
  /** Trainings und Vorlagen ohne Konto, die sich ins angemeldete übernehmen lassen */
  guestWaiting: number;
}

function load(scope: string) {
  const library = storage.library(scope);
  const localWorkouts = storage.localWorkouts(scope);
  const current = storage.current(scope);
  // Endete die App genau beim Beenden, liegt dasselbe Training fertig und laufend vor. Das fertige zählt.
  const finished = [...localWorkouts, ...(library?.workouts ?? [])].some((w) => w.id === current?.id);
  return {
    scope,
    library: library ?? emptyLibrary(),
    localWorkouts,
    edits: storage.edits(scope),
    current: finished ? null : current,
    // Ohne Kontokopie gilt das Konto als noch nicht geladen, sonst passen die Übungen nicht.
    lastSync: library ? storage.lastSync(scope) : null,
    guestWaiting: scope === GUEST ? 0 : storage.localWorkouts(GUEST).length + storage.edits(GUEST).length,
  };
}

function initialState(): AppState {
  const prefs = storage.prefs();
  setLang(prefs.lang ?? deviceLang());
  return { ...load(storage.scope()), draft: null, draftBase: null, email: null, rest: storage.rest(), prefs, sync: 'idle' };
}

let state = initialState();
// Nach einem Neustart: Anzeige einer alten Pause entfernen, eine laufende wieder zeigen.
syncRestActivity(state.rest);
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

let mergedFor: { library: Library; local: Workout[]; edits: Edit[]; result: Library } | null = null;

/** Kontodaten plus alles, was nur auf diesem Gerät liegt. Trainings neueste zuerst. */
export function fullLibrary(s: AppState): Library {
  if (mergedFor?.library === s.library && mergedFor.local === s.localWorkouts && mergedFor.edits === s.edits) return mergedFor.result;
  const localIds = new Set(s.localWorkouts.map((w) => w.id));
  const workouts = [...s.localWorkouts, ...s.library.workouts.filter((w) => !localIds.has(w.id))].sort(
    (a, b) => b.startTime - a.startTime,
  );
  const result = { ...applyEdits(s.library, s.edits), workouts };
  mergedFor = { library: s.library, local: s.localWorkouts, edits: s.edits, result };
  return result;
}

export const unitOf = (s: AppState): Unit => s.prefs.unit ?? (s.library.profile.settings.unit === 'lbs' ? 'lbs' : 'kg');
export const langOf = (s: AppState): Lang => s.prefs.lang ?? deviceLang();
/** Selbst gewählte Pause für alle Übungen, sonst null: Dann richtet sie sich nach der Übung. */
export function ownRestSecOf(s: AppState): number | null {
  if (s.prefs.restSec !== undefined) return s.prefs.restSec && clampRest(s.prefs.restSec);
  const web = Number(s.library.profile.settings.restTimer?.sec);
  return web && web !== WEB_DEFAULT_REST_SEC ? clampRest(web) : null;
}
export function restSecFor(s: AppState, entry: WorkoutEntry, kind: SetKind = 'N'): number {
  return entry.restSec ?? ownRestSecOf(s) ?? autoRestSec(entryName(s.library, entry), entryType(s.library, entry), kind);
}
/** Mobility läuft ohne Pause weiter, außer man hat für die Übung selbst eine eingestellt. */
export const hasRest = (library: Library, workout: Workout, entry: WorkoutEntry): boolean =>
  entryType(library, entry) !== 'stretch' && (entryDomain(library, entry, workout) === 'gym' || !!entry.restSec);
/** Gewicht der Stange für diese Übung, in der angezeigten Einheit. */
export const barKey = (s: AppState, entry: WorkoutEntry) => `${unitOf(s)}:${entry.isCustom ? 'frei' : entry.exId}`;
export const barOf = (s: AppState, entry: WorkoutEntry): number =>
  s.prefs.bars?.[barKey(s, entry)] ?? equipment(s.library.profile.settings, unitOf(s)).bar;
export const showsEffort = (s: AppState) => s.prefs.effort ?? true;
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

/** Feste Kennungen, damit beim Löschen und Verschieben jede Zeile ihre eigene bleibt. */
const keyedSet = (s: WorkoutSet): WorkoutSet => ({ ...s, key: uid() });
const keyed = (e: WorkoutEntry): WorkoutEntry => ({ ...e, key: uid(), sets: e.sets.map(keyedSet) });

export type DoneResult =
  | { kind: 'empty'; reason: 'fillFirst' | 'easeInFill' | 'holdUnclear' }
  | { kind: 'done'; next: string | null; record: PersonalRecord | null };

export const workoutActions = {
  /** Startet nur, wenn keins läuft: ein laufendes Training wird nie ersetzt. */
  start(workout: Workout): boolean {
    if (state.current || !isReady(state)) return false;
    const library = fullLibrary(state);
    setCurrent({ ...workout, exercises: workout.exercises.map((e) => keyed(prepareEntry(library, workout, e))) });
    return true;
  },

  discard() {
    workoutActions.skipRest();
    setCurrent(null);
  },

  addExercises(entries: WorkoutEntry[]) {
    const { current } = state;
    if (!current) return;
    const library = fullLibrary(state);
    const prepared = entries.map((e) => keyed(prepareEntry(library, current, e)));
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
  /** null = wieder passend zur Übung */
  setRest: (index: number, sec: number | null) =>
    editEntry(index, ({ restSec: _old, ...e }) => (sec == null ? e : { ...e, restSec: clampRest(sec) })),

  addSet: (index: number, type: ExType) =>
    editEntry(index, (e) => ({ ...e, sets: [...e.sets, keyedSet(blankSet(type, e.sets.at(-1)))] })),

  /** Aufwärmsätze zum heutigen Arbeitsgewicht, sonst zum letzten. */
  addWarmup(index: number): 'added' | 'noWeight' | 'tooLight' {
    const { current } = state;
    const entry = current?.exercises[index];
    if (!current || !entry) return 'noWeight';
    const library = fullLibrary(state);
    const last = lastTime(library, current, entry);
    const top = (sets: WorkoutSet[]) =>
      Math.max(0, ...sets.filter((s) => (s.type ?? 'N') === 'N').map((s) => Number(s.weight) || 0));
    const target = top(entry.sets) || (last && !valuesAreOld(library, current, last.date) ? top(last.sets) : 0);
    if (!target) return 'noWeight';
    const warmups = warmupSets(target, unitOf(state), usesBarbell(library, entry) ? barOf(state, entry) : 0);
    if (!warmups.length) return 'tooLight';
    editEntry(index, (e) => ({ ...e, sets: [...warmups.map(keyedSet), ...e.sets] }));
    return 'added';
  },

  removeSet: (index: number, k: number) =>
    editEntry(index, (e) => ({ ...e, sets: e.sets.filter((_, i) => i !== k) })),

  /** Macht `removeSet` rückgängig, auch wenn die Übung inzwischen woanders steht. */
  restoreSet: (entryKey: string | undefined, k: number, set: WorkoutSet) =>
    editEntry(entryKey ? state.current?.exercises.findIndex((e) => e.key === entryKey) ?? -1 : -1, (e) => ({ ...e, sets: [...e.sets.slice(0, k), set, ...e.sets.slice(k)] })),

  updateSet: (index: number, k: number, patch: Partial<WorkoutSet>) =>
    editEntry(index, (e) => {
      const { pr, ...old } = e.sets[k] ?? {};
      let next: WorkoutSet = { ...old, ...patch };
      // Rekord und Anstrengung gelten nur für die Werte, mit denen sie eingetragen wurden.
      if (next.weight === old.weight && next.reps === old.reps && next.type === old.type) {
        if (pr) next.pr = pr;
      } else if (!('rpe' in patch)) next = withoutEffort(next);
      return { ...e, sets: e.sets.map((s, i) => (i === k ? next : s)) };
    }),

  /**
   * Feld verlassen: Ohne Werte ist der Satz nicht mehr erledigt, sonst fiele er
   * beim Beenden still weg. Nicht schon beim Tippen, "0:45" beginnt mit einer Null.
   */
  settleSet(index: number, k: number) {
    const set = state.current?.exercises[index]?.sets[k];
    if (set?.done && !setHasData(set)) editEntry(index, (e) => ({ ...e, sets: markUndone(e.sets, k) }));
  },

  /** Stoppt die Zeit für diesen Satz. Es läuft immer nur eine. */
  startHold(index: number, k: number) {
    workoutActions.stopHolds();
    workoutActions.skipRest();
    editEntry(index, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === k ? { ...s, holdAt: Date.now() } : s)) }));
  },
  /** Beendet laufende Zeiten und trägt sie ein. */
  stopHolds() {
    const { current } = state;
    if (!current?.exercises.some((e) => e.sets.some((s) => s.holdAt))) return;
    const library = fullLibrary(state);
    setCurrent({
      ...current,
      exercises: current.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => stopHold(s, entryType(library, e))) })),
    });
  },

  /** Intervalle zu einer Übung oder, ohne `index`, als eigener Eintrag. */
  addIntervals(done: IntervalSet, index: number | null) {
    const { current } = state;
    if (!current) return;
    if (index != null && current.exercises[index]) {
      editEntry(index, (e) => ({ ...e, hiitSets: [...(e.hiitSets ?? []), done] }));
      return;
    }
    // Kategorie: Ältere Versionen der Web-App erkennen den Typ nur daran.
    const entry: WorkoutEntry = {
      isCustom: true, customName: t('intervals'), customCategory: 'Cardio', exType: 'cardio', sets: [], hiitSets: [done], key: uid(),
    };
    setCurrent({ ...current, exercises: [...current.exercises, entry] });
  },
  removeIntervals: (index: number, k: number) =>
    editEntry(index, (e) => ({ ...e, hiitSets: e.hiitSets?.filter((_, i) => i !== k) })),

  /** Hakt ab und übernimmt dabei die Werte vom letzten Mal, sofern sie noch frisch sind. */
  checkSet(index: number, k: number): DoneResult {
    const timed = state.current?.exercises[index]?.sets[k];
    if (timed?.holdAt) {
      const measured = heldSec(timed) != null;
      workoutActions.stopHolds();
      // Nichts gemessen: nicht mit der Zeit vom letzten Mal abhaken.
      if (!measured) return { kind: 'empty', reason: 'holdUnclear' };
    }
    const { current } = state;
    const entry = current?.exercises[index];
    const set = entry?.sets[k];
    if (!current || !entry || !set) return { kind: 'empty', reason: 'fillFirst' };
    const library = fullLibrary(state);
    const last = lastTime(library, current, entry);
    const ghost = ghostSet(entry.sets, k, last);
    const old = !!last && valuesAreOld(library, current, last.date);
    const filled = old ? set : fillFromGhost(set, ghost, entryType(library, entry));
    // Das graue Gewicht steht noch da, zählt aber nicht: nicht ohne Gewicht speichern.
    const weightOpen = old && Number(ghost?.weight) > 0 && isEmpty(set.weight);
    if (weightOpen || !setHasData(filled)) return { kind: 'empty', reason: old ? 'easeInFill' : 'fillFirst' };
    return workoutActions.completeSet(index, k, filled);
  },

  /** Hakt ab, startet die Pause und meldet einen Rekord. `filled` enthält übernommene Werte vom letzten Mal. */
  completeSet(index: number, k: number, filled: WorkoutSet): DoneResult {
    const { current } = state;
    const entry = current?.exercises[index];
    if (!current || !entry || !setHasData(filled)) return { kind: 'empty', reason: 'fillFirst' };

    const library = fullLibrary(state);
    let sets = markDone(entry.sets.map((s, i) => (i === k ? filled : s)), k);

    // Verglichen wird mit früheren Trainings und den schon abgehakten Sätzen von heute.
    const earlier = entry.sets.filter((s, i) => i !== k && s.done);
    const before = previousBest(library, current, entry);
    const record = recordIn([filled], before && bestOf(before, earlier), entryName(library, entry));
    if (record) sets = sets.map((s, i) => (i === k ? { ...s, pr: true } : s));

    editEntry(index, (e) => ({ ...e, sets }));

    // Ein Dropsatz folgt direkt, ohne Pause und vor dem Supersatz-Partner.
    const following = sets[k + 1];
    if (following?.type === 'D' && !following.done) return { kind: 'done', next: null, record };
    const partner = nextInSuperset(current.exercises, index);
    if (partner) return { kind: 'done', next: entryName(library, partner), record };
    // Nach dem Supersatz geht es wieder vorne los: Die längste Pause der Gruppe zählt.
    const group = entry.supersetGroup ? current.exercises.filter((e) => e.supersetGroup === entry.supersetGroup) : [entry];
    const rests = group.filter((e) => hasRest(library, current, e)).map((e) => restSecFor(state, e, filled.type));
    if (restEnabledOf(state) && rests.length) workoutActions.startRest(Math.max(...rests));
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
  /** Pause ist abgelaufen: Leiste weg, die Mitteilung bleibt. Sie bringt den Ton. Den Sperrbildschirm räumt rest-activity selbst auf. */
  endRest() {
    storage.saveRest(null);
    set({ rest: null });
  },
};

function setRestTimer(rest: RestTimer | null) {
  storage.saveRest(rest);
  set({ rest });
  syncRestActivity(rest);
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

/* ---- Vorlagen und Programme ---- */

function setEdits(edits: Edit[]) {
  storage.saveEdits(state.scope, edits);
  set({ edits });
}

export function saveItem<K extends EditTable>(table: K, item: EditableTypes[K]) {
  if (isReady(state)) setEdits(addEdit(state.edits, state.library, table, item.id, item));
}

export function deleteItem(table: EditTable, id: string) {
  if (!isReady(state)) return;
  const inAccount = state.scope !== GUEST || state.library[table].some((x) => x.id === id);
  // Ohne Konto gibt es niemanden, dem man das Löschen mitteilen müsste.
  setEdits(inAccount ? addEdit(state.edits, state.library, table, id, null) : state.edits.filter((e) => e.table !== table || e.id !== id));
}

const templateById = (id: string) => fullLibrary(state).templates.find((x) => x.id === id);

export const draftActions = {
  /** Ohne ID eine neue Vorlage */
  open(id?: string) {
    const saved = (id && templateById(id)) || null;
    set({ draft: saved ?? { id: uid(), name: '', type: 'training', exerciseIds: [] }, draftBase: saved });
  },
  openCopy(id: string) {
    const source = templateById(id);
    if (source) set({ draft: { ...source, id: uid(), name: t('copyOf', { name: source.name }) }, draftBase: null });
  },
  edit(patch: Partial<Template>) {
    if (state.draft) set({ draft: { ...state.draft, ...patch } });
  },
  addExercises(ids: string[]) {
    if (state.draft) draftActions.edit({ exerciseIds: [...state.draft.exerciseIds, ...ids] });
  },
  setTarget(exId: string, target: Target | null) {
    const { [exId]: old, ...others } = state.draft?.targets ?? {};
    // Felder, die diese Version nicht kennt, bleiben erhalten.
    const { sets: _s, repsMin: _a, repsMax: _b, ...unknown } = old ?? {};
    const next = { ...unknown, ...target };
    draftActions.edit({ targets: Object.keys(next).length ? { ...others, [exId]: next } : others });
  },
  changed(): boolean {
    const { draft, draftBase } = state;
    if (!draft) return false;
    return draftBase ? !same(tidy(draft), tidy(draftBase)) : !!draft.name.trim() || draft.exerciseIds.length > 0;
  },
  save() {
    const { draft, draftBase } = state;
    if (!draft || !draftActions.changed()) return;
    // Ein Abgleich kann die Vorlage geändert haben, während sie hier offen war.
    const now = draftBase && templateById(draft.id);
    saveItem('templates', tidy(now ? mergeItem(tidy(draftBase), tidy(draft), now) : draft));
  },
};

/** Zielwerte entfernter Übungen fallen weg, der Bereich folgt aus den Übungen. */
function tidy(x: Template): Template {
  const targets = Object.fromEntries(Object.entries(x.targets ?? {}).filter(([id]) => x.exerciseIds.includes(id)));
  return { ...x, name: x.name.trim(), targets: Object.keys(targets).length ? targets : null, domain: templateDomain(state.library, x) };
}

/* ---- Konto (benutzt von account.ts) ---- */

/** Vor dem Hochladen festhalten, was losgeschickt wird, falls die Antwort ausbleibt. */
export function editSending(edit: Edit, sent: Template | Program) {
  setEdits(state.edits.map((e) => (e.table === edit.table && e.id === edit.id ? { ...e, sent } : e)));
}

/** Erst in die Kontokopie übernehmen, dann aus der Warteschlange nehmen. */
export function editSaved(sent: Edit, saved: Edit['item']) {
  saveLibrary(withSaved(state.library, sent.table, sent.id, saved), state.lastSync);
  setEdits(settleEdit(state.edits, sent, saved));
}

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
  set({ ...load(scope), draft: null, draftBase: null, sync: 'idle' });
}

/** Trainings, die ohne Konto entstanden sind. */
export const guestWorkouts = () => (state.scope === GUEST ? [] : storage.localWorkouts(GUEST));

/**
 * Übernimmt sie auf Wunsch ins angemeldete Konto. Gibt zurück, wie viele Vorlagen
 * hier bleiben, weil es ihre Übungen im Konto nicht gibt.
 */
export function adoptGuestWorkouts(): number {
  const guest = guestWorkouts();
  const edits = state.scope === GUEST ? [] : storage.edits(GUEST);
  if (!(guest.length || edits.length) || !isReady(state)) return 0;
  const known = new Set(fullLibrary(state).workouts.map((w) => w.id));
  const adopted = guest.filter((w) => !known.has(w.id)).map((w) => adoptWorkout(w, state.library));
  setLocalWorkouts([...state.localWorkouts, ...adopted]);
  storage.saveLocalWorkouts(GUEST, []);
  const left = edits.filter((e) => {
    const template = e.table === 'templates' && e.item && adoptTemplate(e.item as Template, state.library);
    if (template) saveItem('templates', template);
    return !template;
  });
  storage.saveEdits(GUEST, left);
  set({ guestWaiting: left.length });
  return left.length;
}
