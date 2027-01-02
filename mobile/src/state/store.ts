// Zustand der App. Jede Änderung am laufenden Training wird sofort gespeichert.
import { useSyncExternalStore } from 'react';

import { hasValue, linkSuperset, openSetsFor, swapEntry, unlinkSuperset } from '../core/arrange';
import { addEdit, applyEdits, editFor, mergeItem, profileFields, same, settleEdit, withSaved, type Edit, type EditableTypes, type EditTable } from '../core/edits';
import {
  adoptExercises, adoptTemplate, adoptWorkout, editedExercise, formOf, isStarted, isTrained, swapExercise, type ExerciseForm,
} from '../core/exercise-edit';
import { sizeOf, usedExercises, type Backup } from '../core/backup';
import { emptyLibrary, entryDomain, entryName, entryType, exerciseType, findExercise, fold, isUnilateral, machineOf, START_EXERCISES, templateDomain, usesBarbell, usesPlates } from '../core/exercises';
import type { Lang, Unit } from '../core/format';
import { autoRestSec, clampRest, shiftRest, startRest, WEB_DEFAULT_REST_SEC, type RestTimer } from '../core/rest';
import { absencesOf, adoptAbsences, dropAbsence, endAbsence, endComeback, putAbsence } from '../core/ease';
import { editedWorkout, minutesOf, withKeys, withMinutes } from '../core/past';
import { programOf, type ProgramForm } from '../core/program';
import { foodNamed, goalsOf, hasPlanText, mealPlanOf, type Meal } from '../core/nutrition';
import { fromExercise, fromProgram, GOALS_ID, PROFILE_ID } from '../core/rows';
import { sharedItems, type Shared } from '../core/share';
import { isStartGoals, START_FOODS } from '../core/start-foods';
import { isPaused, openRunSet, placeRun, type FinishedRun, type RunTarget } from '../core/run';
import type { ExerciseFlags, ExType, IntervalSet, Library, MealPlan, Measurement, Food, FoodEntry, FoodLog, GoalValues, SetKind, Supplement, SupplementLog, Target, Template, WeekStatus, Workout, WorkoutEntry, WorkoutSet } from '../core/types';
import { intakesOf, logId } from '../core/supplements';
import {
  bestOf, blankSet, dropLoneSupersets, fillFromGhost, finishWorkout, ghostSet, isEmpty, lastTime, markDone,
  markUndone, nextInSuperset, prepareEntry, previousBest, recordIn, heldSec, setHasData, stopHold, uid, isOld, weightOpen, withoutEffort,
  type PersonalRecord,
} from '../core/workout';
import { adoptSports, withSportIds, type LiveUnit } from '../core/sports';
import { equipment, warmupSets } from '../core/loading';
import { deviceLang, setLang, t } from '../lib/i18n';
import { syncRestActivity } from '../lib/rest-activity';
import { clearRestEnd, scheduleRestEnd } from '../lib/rest-notification';
import { starterItems, STARTERS } from '../core/starter';
import { GUEST, storage, TRAINING_VIEWS, type Prefs } from './storage';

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
  /** So ging das Formular auf. Beim Vorschlag nach dem Training ist das schon anders als gespeichert. */
  draftOpened: Template | null;
  /** Gerade getauscht: für „Rückgängig“ */
  swapUndo: { key: string; before: WorkoutEntry; name: string } | null;
  /** Gespeichertes Training, das gerade bearbeitet wird, und sein Stand beim Öffnen */
  past: Workout | null;
  pastBase: Workout | null;
  /** Zuletzt geändertes oder gelöschtes Training, solange es sich zurücknehmen lässt */
  pastUndo: { id: number; before: Workout; after: Workout | null } | null;
  /** Gerade angelegte Übung, auf die die Auswahl wartet */
  created: string | null;
  current: Workout | null;
  /** Laufende Einheit einer eigenen Sportart */
  unit: LiveUnit | null;
  rest: RestTimer | null;
  /** Ausgeblendete Hinweise und bis wann */
  hints: Record<string, number>;
  prefs: Prefs;
  sync: SyncStatus;
  lastSync: number | null;
  /** Trainings, Vorlagen und Übungen ohne Konto, die sich ins angemeldete übernehmen lassen */
  guestWaiting: number;
}

/** Startübungen, zu denen jemand ohne Konto etwas angegeben hat. Archiviertes allein zählt nicht. */
const guestFlagged = (edits: Edit[]) => {
  const { exercises, profile } = applyEdits(emptyLibrary(), edits);
  return exercises.map((x) => x.id).filter((id) => {
    const { archived: _archived, ...own } = profile.exerciseFlags[id] ?? {};
    return Object.keys(own).length > 0;
  });
};

/** Was sich ins Konto übernehmen lässt. Gelöschtes und Archiviertes ist für sich genommen nichts davon. */
const guestItems = (edits: Edit[]) => new Set([
  // Haken gehören zu ihrem Supplement.
  ...edits.filter((e) => e.item && e.table !== 'profiles' && e.table !== 'supplement_log' && !(e.table === 'meal_plans' && !hasPlanText(e.item as MealPlan))).map((e) => e.id), ...guestFlagged(edits),
  ...absencesOf(applyEdits(emptyLibrary(), edits)).map((a) => a.id),
]).size;

/** Frühere Fassungen speicherten Zeiträume ohne Kennung. Die passen zu keinem im Konto und kommen mit dem nächsten Abgleich neu. */
const withKnownAbsences = (library: Library | null): Library | null =>
  library?.profile.weekStatus?.absences?.some((a) => !a?.id) ? { ...library, profile: { ...library.profile, weekStatus: {} } } : library;

function load(scope: string) {
  const library = withKnownAbsences(storage.library(scope));
  const localWorkouts = storage.localWorkouts(scope);
  const current = storage.current(scope);
  // Endete die App genau beim Beenden, liegt dasselbe Training fertig und laufend vor. Das fertige zählt.
  const unit = storage.unit(scope);
  const isSaved = (id: string | undefined) => [...localWorkouts, ...(library?.workouts ?? [])].some((w) => w.id === id);
  return {
    scope,
    library: library ?? emptyLibrary(),
    localWorkouts,
    edits: storage.edits(scope),
    hints: storage.hints(scope),
    current: isSaved(current?.id) ? null : current,
    unit: isSaved(unit?.id) ? null : unit,
    // Ohne Kontokopie gilt das Konto als noch nicht geladen, sonst passen die Übungen nicht.
    lastSync: library ? storage.lastSync(scope) : null,
    guestWaiting: scope === GUEST ? 0 : storage.localWorkouts(GUEST).length + guestItems(storage.edits(GUEST)),
  };
}

const NO_DRAFTS = { draft: null, draftBase: null, draftOpened: null, swapUndo: null, past: null, pastBase: null, pastUndo: null, created: null };

function initialState(): AppState {
  const prefs = storage.prefs();
  setLang(prefs.lang ?? deviceLang());
  const account = load(storage.scope());
  // Wer von einer älteren App-Version kommt, braucht keine Startseite mehr.
  if (!prefs.welcomed && (account.scope !== GUEST || account.current || account.localWorkouts.length || account.edits.length)) {
    prefs.welcomed = true;
    storage.savePrefs(prefs);
  }
  return { ...account, ...NO_DRAFTS, email: null, rest: storage.rest(), prefs, sync: 'idle' };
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

function withLocal({ library, localWorkouts }: AppState): Library {
  const localIds = new Set(localWorkouts.map((w) => w.id));
  return { ...library, workouts: [...localWorkouts, ...library.workouts.filter((w) => !localIds.has(w.id))] };
}

/** Kontodaten plus alles, was nur auf diesem Gerät liegt. Trainings neueste zuerst. */
export function fullLibrary(s: AppState): Library {
  if (mergedFor?.library === s.library && mergedFor.local === s.localWorkouts && mergedFor.edits === s.edits) return mergedFor.result;
  const result = applyEdits(withLocal(s), s.edits);
  result.workouts = [...result.workouts].sort((a, b) => b.startTime - a.startTime);
  mergedFor = { library: s.library, local: s.localWorkouts, edits: s.edits, result };
  return result;
}

export const unitOf = (s: AppState): Unit => s.prefs.unit ?? (s.library.profile.settings.unit === 'lbs' ? 'lbs' : 'kg');
/** Seite im Tab „Training“. Aus einer Sicherung oder späteren Fassung kann dort alles stehen. */
export const trainingViewOf = (s: AppState) => TRAINING_VIEWS.find((view) => view === s.prefs.trainingView) ?? 'gym';
/** Unbekanntes heißt: wie das Handy. */
export const appearanceOf = ({ prefs: { appearance } }: AppState) => (appearance === 'light' || appearance === 'dark' ? appearance : 'auto');
export const langOf = (s: AppState): Lang => s.prefs.lang ?? deviceLang();
/** Selbst gewählte Pause für alle Übungen, sonst null: Dann richtet sie sich nach der Übung. */
export function ownRestSecOf(s: AppState): number | null {
  if (s.prefs.restSec !== undefined) return s.prefs.restSec && clampRest(s.prefs.restSec);
  const web = Number(s.library.profile.settings.restTimer?.sec);
  return web && web !== WEB_DEFAULT_REST_SEC ? clampRest(web) : null;
}
export function restSecFor(s: AppState, entry: WorkoutEntry, kind: SetKind = 'N'): number {
  return entry.restSec ?? ownRestSecOf(s) ?? autoRestSec(entryName(fullLibrary(s), entry), entryType(fullLibrary(s), entry), kind);
}
/** Mobility läuft ohne Pause weiter, außer man hat für die Übung selbst eine eingestellt. */
export const hasRest = (library: Library, workout: Workout, entry: WorkoutEntry): boolean =>
  entryType(library, entry) !== 'stretch' && (entryDomain(library, entry, workout) === 'gym' || !!entry.restSec);
export const MACHINE_KEY = 'maschine:';
/** Gewicht der Stange für diese Übung, in der angezeigten Einheit. An einer Maschine ihr Eigengewicht, das meist niemand mitzählt. */
export const barKey = (s: AppState, entry: WorkoutEntry) => 
  // Eine Stange von früher ist nicht das Eigengewicht der Maschine.
  `${unitOf(s)}:${machineOf(fullLibrary(s), entry.exId) ? MACHINE_KEY : ''}${entry.isCustom ? 'frei' : entry.exId}`;
export const barOf = (s: AppState, entry: WorkoutEntry): number =>
  s.prefs.bars?.[barKey(s, entry)] ?? (machineOf(fullLibrary(s), entry.exId) ? 0 : equipment(s.library.profile.settings, unitOf(s)).bar);
export const showsEffort = (s: AppState) => s.prefs.effort ?? true;
export const showsModeFrame = (s: AppState) => s.prefs.modeFrame ?? true;
export const showsProteinWeek = (s: AppState) => s.prefs.proteinWeek ?? true;
export const restEnabledOf = (s: AppState) =>
  s.prefs.restTimer ?? s.library.profile.settings.restTimer?.enabled !== false;
/** Im Konto erst loslegen, wenn dessen Übungen geladen sind; sonst passen die IDs nicht. */
export const isReady = (s: AppState) => s.scope === GUEST || s.lastSync != null;
export const restSoundOf = (s: AppState) =>
  s.prefs.restSound ?? s.library.profile.settings.restTimer?.sound !== false;

/** Eine Übung ändert oft auch das Profil. Das zählt nicht als zweite Änderung. */
export function pendingEdits({ edits, localWorkouts }: AppState): number {
  // Ein Training, das selbst noch wartet, zählt auch mit Änderung nur einmal.
  const local = new Set(localWorkouts.map((w) => w.id));
  return edits.filter((e) => e.table !== 'profiles' && !local.has(e.id)).length || Math.min(edits.filter((e) => e.table === 'profiles').length, 1);
}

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

/** Rekord und Anstrengung gelten nur für die Werte, mit denen sie eingetragen wurden. */
function patchedSet({ pr, ...old }: WorkoutSet, patch: Partial<WorkoutSet>): WorkoutSet {
  const next: WorkoutSet = { ...old, ...patch };
  if (next.weight === old.weight && next.reps === old.reps && next.type === old.type) return pr ? { ...next, pr } : next;
  return 'rpe' in patch ? next : withoutEffort(next);
}

export type DoneResult =
  | { kind: 'empty'; reason: 'fillFirst' | 'easeInFill' | 'claudeNoWeight' | 'holdUnclear' }
  | { kind: 'done'; next: string | null; record: PersonalRecord | null };

export const workoutActions = {
  /** Startet nur, wenn keins läuft: ein laufendes Training wird nie ersetzt. */
  start(workout: Workout): boolean {
    if (state.current || state.unit || !isReady(state)) return false;
    const library = fullLibrary(state);
    setCurrent({ ...workout, exercises: workout.exercises.map((e) => keyed(prepareEntry(library, workout, e, unitOf(state)))) });
    return true;
  },

  /** Nach einer Pause oder im Deload trotzdem wie sonst. Angefangene Übungen bleiben, wie sie sind. */
  trainNormally() {
    const { current } = state;
    if (!current) return;
    const library = fullLibrary(state);
    const next = { ...current, normal: true };
    setCurrent({
      ...next,
      exercises: current.exercises.map((e) => ((e.eased || e.goal) && !isStarted(e) ? keyed(prepareEntry(library, next, { ...e, sets: [] }, unitOf(state))) : e)),
    });
  },

  discard() {
    workoutActions.skipRest();
    if (state.current) storage.keepRunsIn(state.scope, state.current.id, []);
    setCurrent(null);
  },

  addExercises(entries: WorkoutEntry[]) {
    const { current } = state;
    if (!current) return;
    const library = fullLibrary(state);
    const prepared = entries.map((e) => keyed(prepareEntry(library, current, e, unitOf(state))));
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

  linkSuperset(index: number, partner: number) {
    if (state.current) setCurrent({ ...state.current, exercises: linkSuperset(state.current.exercises, index, partner) });
  },
  unlinkSuperset(index: number) {
    if (state.current) setCurrent({ ...state.current, exercises: unlinkSuperset(state.current.exercises, index) });
  },
  /** `key` statt Platz: Während der Auswahl kann sich die Reihenfolge ändern. */
  swapExercise(key: string, next: WorkoutEntry) {
    const position = () => state.current?.exercises.findIndex((e) => e.key === key) ?? -1;
    const index = position();
    if (index < 0 || (next.exId && state.current!.exercises.some((e) => e.exId === next.exId))) return;
    // Eine laufende Zeit an einer anderen Übung geht weiter.
    if (state.current!.exercises[index].sets.some((s) => s.holdAt)) workoutActions.stopHolds();
    const current = state.current!;
    const before = current.exercises[index];
    const library = fullLibrary(state);
    const fresh = keyed(openSetsFor(library, before, prepareEntry(library, current, next, unitOf(state))));
    setCurrent({ ...current, exercises: swapEntry(current.exercises, index, fresh) });
    set({ swapUndo: { key: fresh.key!, before, name: entryName(library, fresh) } });
  },
  /** Nur solange an der neuen Übung nichts eingetragen ist. */
  undoSwap({ key, before }: NonNullable<AppState['swapUndo']>) {
    const { current } = state;
    const fresh = current?.exercises.find((e) => e.key === key);
    if (!current || !fresh || isStarted(fresh)) return;
    // Was seit dem Tausch an der alten dazukam, bleibt. Nur ihre leeren Sätze kommen zurück.
    const kept = current.exercises.find((e) => e.key === before.key);
    const old = kept ? { ...kept, supersetGroup: before.supersetGroup, sets: [...kept.sets, ...before.sets.filter((s) => !hasValue(s))] } : before;
    const exercises = current.exercises.filter((e) => e !== kept).map((e) => (e === fresh ? old : e));
    setCurrent({ ...current, exercises: dropLoneSupersets(exercises) });
  },
  swapSeen: () => set({ swapUndo: null }),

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
    const target = top(entry.sets) || (entry.goal ? top(entry.goal) : last && !isOld(library, current, entry, last) ? top(last.sets) : 0);
    if (!target) return 'noWeight';
    const warmups = warmupSets(target, unitOf(state), usesBarbell(library, entry) || (machineOf(library, entry.exId) && usesPlates(library, entry)) ? barOf(state, entry) : 0);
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
    editEntry(index, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === k ? patchedSet(s, patch) : s)) })),

  /**
   * Feld verlassen: Ohne Werte ist der Satz nicht mehr erledigt, sonst fiele er
   * beim Beenden still weg. Nicht schon beim Tippen, "0:45" beginnt mit einer Null.
   */
  settleSet(index: number, k: number) {
    const { current } = state;
    const entry = current?.exercises[index];
    const set = entry?.sets[k];
    if (!current || !entry || !set?.done) return;
    if (!setHasData(set)) return editEntry(index, (e) => ({ ...e, sets: markUndone(e.sets, k) }));
    // Nach einer Korrektur kann der Satz weiter ein Rekord sein oder erst einer werden.
    if (set.pr) return;
    const library = fullLibrary(state);
    const before = previousBest(library, current, entry);
    const earlier = entry.sets.filter((s) => s !== set && s.done && Number(s.doneAt) < Number(set.doneAt));
    if (recordIn([set], before && bestOf(before, earlier), entryName(library, entry))) editEntry(index, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === k ? { ...s, pr: true } : s)) }));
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
    const ghost = ghostSet(entry, k, last);
    const old = isOld(library, current, entry, last);
    const filled = old ? set : fillFromGhost(set, ghost, entryType(library, entry));
    // Das graue Gewicht steht noch da, zählt aber nicht: nicht ohne Gewicht speichern.
    const missing = old && Number(ghost?.weight) > 0 && isEmpty(set.weight);
    if (isEmpty(set.weight) && weightOpen(library, current, entry)) return { kind: 'empty', reason: 'claudeNoWeight' };
    if (missing || !setHasData(filled)) return { kind: 'empty', reason: old ? 'easeInFill' : 'fillFirst' };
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
    // Aufgewärmt wird für sich, gewechselt erst ab dem ersten Arbeitssatz.
    const warmup = filled.type === 'W';
    const partner = warmup ? undefined : nextInSuperset(current.exercises, index);
    if (partner) return { kind: 'done', next: entryName(library, partner), record };
    // Nach dem Supersatz geht es wieder vorne los: Die längste Pause der Gruppe zählt.
    const group = entry.supersetGroup && !warmup ? current.exercises.filter((e) => e.supersetGroup === entry.supersetGroup) : [entry];
    const rests = group.filter((e) => hasRest(library, current, e)).map((e) => restSecFor(state, e, filled.type));
    if (restEnabledOf(state) && rests.length) workoutActions.startRest(Math.max(...rests));
    return { kind: 'done', next: null, record };
  },

  uncheckSet: (index: number, k: number) => editEntry(index, (e) => ({ ...e, sets: markUndone(e.sets, k) })),

  /** Trägt einen aufgezeichneten Lauf ein. false = dieses Training läuft nicht mehr. */
  placeRun(run: FinishedRun, into: RunTarget, rest = true): boolean {
    const { current } = state;
    if (current?.id !== into.workoutId) return false;
    const library = fullLibrary(state);
    const next = placeRun(library, current, run, into);
    if (next === current) return true;
    setCurrent(next);
    // Nach dem Aufwärmen oder am Ende stört eine Pause. Sie kommt nur, wenn noch ein Abschnitt folgt.
    const entry = next.exercises.find((e) => e.sets.some((s) => s.key === run.id))!;
    const restsNow = openRunSet(entry) >= 0 && !nextInSuperset(next.exercises, next.exercises.indexOf(entry));
    if (rest && restsNow && restEnabledOf(state) && hasRest(library, next, entry)) {
      // Sie zählt ab dem Ende des Laufs, nicht erst ab dem Eintragen.
      const left = restSecFor(state, entry) - Math.round((Date.now() - run.endTime) / 1000);
      if (left > 0) workoutActions.startRest(left);
    }
    return true;
  },

  finish(keepUnchecked: boolean): Workout | null {
    const { current } = state;
    if (!current) return null;
    const done = finishWorkout(fullLibrary(state), current, { keepUnchecked });
    workoutActions.skipRest();
    // Erst das fertige Training sichern, dann das laufende entfernen.
    setLocalWorkouts([...state.localWorkouts.filter((w) => w.id !== done.id), done]);
    setCurrent(null);
    storage.keepRunsIn(state.scope, done.id, current.exercises.flatMap((e) => e.sets).filter((s) => setHasData(s) && (keepUnchecked || s.done)));
    return done;
  },

  startRest(sec: number) {
    // Der Sperrbildschirm zeigt gerade den Lauf. Ist der pausiert, darf auch eine Satzpause laufen.
    const run = storage.run(state.scope);
    if (run && !isPaused(run)) return;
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
  // Ausgeschaltet soll auch die laufende Pause nicht mehr klingeln.
  if (patch.restTimer === false) workoutActions.skipRest();
}

/** Aus einer Sicherung kann dort alles stehen. */
export const figureOf = (s: AppState) => (s.prefs.figure === 'female' ? 'female' : 'male');

/** Nur ganz am Anfang, bis man ohne Konto loslegt oder sich anmeldet. */
export const showsWelcome = (s: AppState): boolean => s.scope === GUEST && !s.prefs.welcomed;

/** Blendet einen Hinweis im Fortschritt aus. Abgelaufene fallen dabei weg. */
export function hideHint(key: string, until: number, now = Date.now()) {
  const hints = { ...Object.fromEntries(Object.entries(state.hints).filter(([, end]) => end > now)), [key]: until };
  storage.saveHints(state.scope, hints);
  set({ hints });
}

/* ---- Vorlagen und Programme ---- */

function setEdits(edits: Edit[]) {
  storage.saveEdits(state.scope, edits);
  set({ edits });
}

type Change = { [K in EditTable]: [K, EditableTypes[K]] }[EditTable];

/** Mehrere zusammengehörige Änderungen auf einmal. */
function saveItems(changes: Change[]) {
  if (!isReady(state) || !changes.length) return;
  const library = withLocal(state);
  setEdits(changes.reduce((edits, [table, item]) => addEdit(edits, library, table, item.id, item), state.edits));
}

export function saveItem<K extends EditTable>(table: K, item: EditableTypes[K]) {
  saveItems([[table, item] as Change]);
}

export function deleteItem(table: Exclude<EditTable, 'profiles' | 'workouts'>, id: string) {
  if (isReady(state)) setEdits(withoutItem(state.edits, table, id));
}

function withoutItem(edits: Edit[], table: Exclude<EditTable, 'profiles' | 'workouts'>, id: string): Edit[] {
  const inAccount = state.scope !== GUEST || state.library[table]?.some((x) => x.id === id);
  // Ohne Konto gibt es niemanden, dem man das Löschen mitteilen müsste.
  return inAccount ? addEdit(edits, state.library, table, id, null) : edits.filter((e) => e.table !== table || e.id !== id);
}

/* ---- Eigene Sportarten ---- */

export const sportsReady = (s: AppState) => isReady(s) && !!s.library.sports;
export function setUnit(unit: LiveUnit | null) {
  storage.saveUnit(state.scope, unit);
  set({ unit });
}

/* ---- Gespeicherte Trainings ---- */

/** null = löschen */
function writeWorkout(id: string, item: Workout | null) {
  if (state.scope === GUEST) {
    const others = state.localWorkouts.filter((w) => w.id !== id);
    setLocalWorkouts(item ? [...others, { ...item, updated_at: Math.max(Date.now(), (item.updated_at ?? 0) + 1) }] : others);
  } else if (item) saveItem('workouts', item);
  // Auch wenn es noch nicht hochgeladen ist: Vielleicht ist es gerade unterwegs.
  else if (isReady(state)) setEdits(addEdit(state.edits, withLocal(state), 'workouts', id, null));
}

export const updateWorkout = (workout: Workout) => writeWorkout(workout.id, workout);

const workoutById = (id: string) => fullLibrary(state).workouts.find((w) => w.id === id);

function editPast(edit: (exercises: WorkoutEntry[]) => WorkoutEntry[]) {
  if (state.past) set({ past: { ...state.past, exercises: edit(state.past.exercises) } });
}
const editPastEntry = (index: number, edit: (e: WorkoutEntry) => WorkoutEntry) =>
  editPast((exercises) => exercises.map((e, i) => (i === index ? edit(e) : e)));

export const pastActions = {
  open(id: string) {
    const saved = workoutById(id) ?? null;
    set({ past: saved && withKeys(saved), pastBase: saved });
  },
  addExercises: (entries: WorkoutEntry[]) =>
    editPast((exercises) => [
      ...exercises, ...entries.map((e) => keyed({
        ...e, ...(isUnilateral(fullLibrary(state), e.exId) && { unilateral: true as const }), sets: [blankSet(entryType(fullLibrary(state), e))],
      })),
    ]),
  removeExercise: (index: number) => editPast((exercises) => dropLoneSupersets(exercises.filter((_, i) => i !== index))),
  setNote: (index: number, note: string) => editPastEntry(index, (e) => ({ ...e, note })),
  addSet: (index: number, type: ExType) =>
    editPastEntry(index, (e) => ({ ...e, sets: [...e.sets, keyedSet(blankSet(type, e.sets.at(-1)))] })),
  removeSet: (index: number, k: number) => editPastEntry(index, (e) => ({ ...e, sets: e.sets.filter((_, i) => i !== k) })),
  /** Macht `removeSet` rückgängig, auch wenn die Übung inzwischen woanders steht. */
  restoreSet: (entryKey: string | undefined, k: number, set: WorkoutSet) =>
    editPast((exercises) => exercises.map((e) => (e.key === entryKey ? { ...e, sets: [...e.sets.slice(0, k), set, ...e.sets.slice(k)] } : e))),
  updateSet: (index: number, k: number, patch: Partial<WorkoutSet>) =>
    editPastEntry(index, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === k ? patchedSet(s, patch) : s)) })),
  settleSet() {},
  /** Dieselbe Zahl wie vorher ändert nichts, sonst gingen die Sekunden verloren. */
  setMinutes(text: string) {
    const { past, pastBase } = state;
    if (!past || !pastBase) return;
    const endTime = text === String(minutesOf(pastBase) ?? '') ? pastBase.endTime : withMinutes(past, text)?.endTime ?? pastBase.endTime;
    set({ past: { ...past, endTime } });
  },
  removeIntervals: (index: number, k: number) =>
    editPastEntry(index, (e) => ({ ...e, hiitSets: e.hiitSets?.filter((_, i) => i !== k) })),
  changed: (): boolean =>
    !!state.past && !!state.pastBase && !same(editedWorkout(fullLibrary(state), state.pastBase, state.past), state.pastBase),
  save() {
    const { past, pastBase } = state;
    if (!past || !pastBase || !pastActions.changed()) return;
    const edited = editedWorkout(fullLibrary(state), pastBase, past);
    // Ein Abgleich kann das Training geändert haben, während es hier offen war.
    const now = workoutById(past.id);
    writeWorkout(past.id, now ? mergeItem(pastBase, edited, now) : edited);
    set({ pastUndo: { id: Date.now(), before: now ?? pastBase, after: workoutById(past.id)! } });
  },
  remove(id: string) {
    const before = workoutById(id);
    if (!before) return;
    writeWorkout(id, null);
    set({ pastUndo: { id: Date.now(), before, after: null } });
  },
  undo() {
    const { pastUndo } = state;
    if (!pastUndo) return;
    const { before, after } = pastUndo;
    const now = workoutById(before.id);
    // Was seither von einem anderen Gerät kam, bleibt: auch eine Löschung oder ein Training, das dort geändert und deshalb nicht gelöscht wurde.
    if (!after === !now) writeWorkout(before.id, after && now ? mergeItem(after, before, now) : before);
    set({ pastUndo: null });
  },
  forgetUndo: () => set({ pastUndo: null }),
};

/* ---- Übungen ---- */

/** Trainiert, oder schon im Konto und damit vielleicht auf einem anderen Gerät trainiert. */
export const keepsType = (s: AppState, id: string): boolean =>
  (s.scope !== GUEST && s.library.exercises.some((x) => x.id === id)) || isTrained(fullLibrary(s), s.current, id);

/** Übernimmt die beiden Vorlagen für den Anfang. */
export function addStarters() {
  const library = fullLibrary(state);
  // Nach einem doppelten Tipp gibt es sie schon.
  if (library.templates.length) return;
  const { exercises, templates } = starterItems(library, langOf(state), STARTERS.map((x) => t(x.name)), uid);
  saveItems([...exercises.map((x): Change => ['exercises', x]), ...templates.map((x): Change => ['templates', x])]);
}

const withFlags = (library: Library, flags: Record<string, ExerciseFlags>): Change[] => {
  const fields = profileFields(library);
  const exerciseFlags = { ...fields.exerciseFlags, ...flags };
  return same(exerciseFlags, fields.exerciseFlags) ? [] : [['profiles', { ...fields, id: PROFILE_ID, exerciseFlags }]];
};
const inTemplates = (library: Library, from: string, to: string | null): Change[] =>
  library.templates.filter((x) => x.exerciseIds.includes(from)).map((x) => ['templates', swapExercise(x, from, to)]);

export const exerciseActions = {
  /**
   * Speichert das Formular und gibt die Kennung der Übung zurück. Bekommt eine schon
   * trainierte Übung einen anderen Typ, entsteht eine neue und die alte geht ins
   * Archiv: Sonst würden aus Kilos im Verlauf plötzlich Sekunden. Steht sie schon im
   * Konto, kann sie auf einem anderen Gerät trainiert sein, dann gilt dasselbe.
   */
  save(id: string | null, before: ExerciseForm, form: ExerciseForm): string {
    const library = fullLibrary(state);
    const old = findExercise(library, id ?? undefined);
    const newType = !!old && before.type !== form.type && exerciseType(library, old) !== form.type;
    const replaces = newType && keepsType(state, old.id);
    const target = old && !replaces ? old.id : uid();
    const { exercise, flags } = editedExercise(library, old, target, before, form);
    const changed = !old || replaces || !same(fromExercise(exercise), fromExercise(old));
    saveItems([
      ...(changed ? [['exercises', exercise] as Change] : []),
      ...withFlags(library, {
        ...(Object.keys(flags).length || library.profile.exerciseFlags[target] ? { [target]: flags } : {}),
        ...(replaces ? { [old.id]: { ...library.profile.exerciseFlags[old.id], archived: true } } : {}),
      }),
      ...(newType ? inTemplates(library, old.id, target) : []),
    ]);
    if (newType) refreshCurrent(old.id, target);
    return target;
  },
  /** Die dauerhafte Notiz, geschrieben im laufenden Training. */
  setNotes(id: string, notes: string) {
    const library = fullLibrary(state);
    const exercise = findExercise(library, id);
    if (!exercise) return;
    const form = formOf(library, exercise);
    if (notes.trim() !== form.notes.trim()) exerciseActions.save(id, form, { ...form, notes });
  },
  setArchived(id: string, on: boolean) {
    const library = fullLibrary(state);
    const { archived: _old, ...flags } = library.profile.exerciseFlags[id] ?? {};
    saveItems(withFlags(library, { [id]: on ? { ...flags, archived: true } : flags }));
  },
  /** Nur für Übungen, die noch nie trainiert wurden. */
  remove(id: string) {
    const library = fullLibrary(state);
    if (isTrained(library, state.current, id)) return;
    if (state.current) setCurrent({ ...state.current, exercises: dropLoneSupersets(state.current.exercises.filter((e) => e.exId !== id)) });
    saveItems(inTemplates(library, id, null));
    deleteItem('exercises', id);
  },
};

/** Beim Abgleich stellt sich heraus, dass eine gelöschte Übung oder Sportart anderswo trainiert wurde: Dann kommt sie ins Archiv. */
export function keepTrained(table: 'exercises' | 'sports', id: string) {
  setEdits(state.edits.filter((e) => e.table !== table || e.id !== id || e.item));
  if (table === 'sports') {
    const sport = fullLibrary(state).sports?.find((x) => x.id === id);
    if (sport) saveItem('sports', { ...sport, archived: true });
  } else exerciseActions.setArchived(id, true);
}

/* ---- Krank, Urlaub, Deload ---- */

const saveWeekStatus = (change: (ws: WeekStatus) => WeekStatus) => {
  const fields = profileFields(fullLibrary(state));
  const weekStatus = change(fields.weekStatus);
  if (!same(weekStatus, fields.weekStatus)) saveItems([['profiles', { ...fields, id: PROFILE_ID, weekStatus }]]);
};
export const absenceActions = {
  save: (entry: Parameters<typeof putAbsence>[1]) => saveWeekStatus((ws) => putAbsence(ws, entry, uid)),
  remove: (id: string) => saveWeekStatus((ws) => dropAbsence(ws, id)),
  /** Wieder da: Was heute gilt, endet gestern. */
  end: () => saveWeekStatus((ws) => endAbsence(ws)),
};
export const stopComeback = (startedAt: number) => saveWeekStatus((ws) => endComeback(ws, startedAt));

/* ---- Wochenziel und Körpergewicht ---- */

export function saveWeeklyGoal(weeklyGoal: number) {
  const fields = profileFields(fullLibrary(state));
  if (fields.weeklyGoal !== weeklyGoal) saveItems([['profiles', { ...fields, id: PROFILE_ID, weeklyGoal }]]);
}

/** Nach dem Aktualisieren der App fehlen die Messungen bis zum ersten Abgleich. Das heißt nicht, dass es keine gibt. */
export const measurementsReady = (s: AppState) => isReady(s) && s.library.measurements !== undefined;

/** `opened` ist der Stand beim Öffnen des Formulars, null bei einer neuen Messung. */
export function saveMeasurement(opened: Measurement | null, values: Omit<Measurement, 'id' | 'updated_at'>) {
  const now = opened && fullLibrary(state).measurements?.find((m) => m.id === opened.id);
  const edited = { ...opened, ...values, id: opened?.id ?? uid() };
  // Ein Abgleich kann die Messung geändert haben, während sie hier offen war.
  saveItem('measurements', opened && now ? mergeItem(opened, edited, now) : edited);
}

/* ---- Supplements ---- */

/** Wie bei den Messungen. */
export const supplementsReady = (s: AppState) => isReady(s) && !!s.library.supplements && !!s.library.supplement_log;

/** `opened` ist der Stand beim Öffnen des Formulars, null bei einem neuen. */
export function saveSupplement(opened: Supplement | null, edited: Supplement) {
  const now = opened && fullLibrary(state).supplements?.find((x) => x.id === opened.id);
  const next = opened && now ? mergeItem(opened, edited, now) : edited;
  if (!same(next, now)) saveItem('supplements', next);
}

/** Setzt oder entfernt die Haken eines Tages. */
export function setTaken(ids: string[], day: string, taken: boolean) {
  if (!supplementsReady(state)) return;
  const library = fullLibrary(state);
  const logs = library.supplement_log ?? [];
  if (taken) {
    const open = ids.filter((id) => !intakesOf(library, id).days.has(day));
    return saveItems(open.map((suppId): Change => ['supplement_log', { id: logId(suppId, day), suppId, date: day, taken: true }]));
  }
  // Die Web-App kann für denselben Tag mehrere Zeilen angelegt haben.
  const rows = logs.filter((x) => x.taken && x.date === day && ids.includes(x.suppId));
  setEdits(rows.reduce((edits, x) => withoutItem(edits, 'supplement_log', x.id), state.edits));
}

/* ---- Ernährung ---- */

/** Wie bei den Messungen. */
export const nutritionReady = (s: AppState) => isReady(s) && !!s.library.nutrition_logs && !!s.library.nutrition_goals && !!s.library.food_library;

export function addFoodLogs(entries: FoodEntry[], date: string, meal: Meal): string[] {
  const logs = entries.map((entry): FoodLog => ({ id: uid(), date, meal, entry }));
  saveItems(logs.map((x): Change => ['nutrition_logs', x]));
  return logs.map((x) => x.id);
}
/** `opened` ist der Stand beim Öffnen. */
export function saveFoodLog(opened: FoodLog, edited: FoodLog) {
  const now = fullLibrary(state).nutrition_logs?.find((x) => x.id === opened.id);
  const next = now ? mergeItem(opened, edited, now) : edited;
  if (!same(next, now)) saveItem('nutrition_logs', next);
}
export function removeFoodLogs(ids: string[]) {
  if (isReady(state)) setEdits(ids.reduce((edits, id) => withoutItem(edits, 'nutrition_logs', id), state.edits));
}

/** Nimmt das Löschen zurück. */
export function restoreFoodLog(x: FoodLog) {
  // Hat ein anderes Gerät ihn nach dem Löschen geändert, ist er schon wieder da, und zwar neuer.
  if (!fullLibrary(state).nutrition_logs?.some((y) => y.id === x.id)) saveItem('nutrition_logs', x);
}

/** `opened` ist der Stand beim Öffnen des Formulars, null bei einem neuen. */
export function saveFood(opened: Food | null, edited: Food) {
  const now = opened && fullLibrary(state).food_library?.find((x) => x.id === opened.id);
  const next = opened && now ? mergeItem(opened, edited, now) : edited;
  if (!same(next, now)) saveItem('food_library', next);
}

export const mealPlansReady = (s: AppState) => isReady(s) && !!s.library.meal_plans;

/** Schreibt, was sich daran geändert hat. Aktiv ist danach genau einer, auch die Web-App zeigt dann denselben. */
function savePlans(plans: MealPlan[]) {
  const current = (mealPlanOf({ meal_plans: plans }) ?? plans.find((x) => x.active) ?? plans[0])?.id;
  const saved = new Map(fullLibrary(state).meal_plans?.map((x) => [x.id, x]));
  saveItems(plans.map((x) => ({ ...x, active: x.id === current })).filter((x) => !same(x, saved.get(x.id))).map((x): Change => ['meal_plans', x]));
}

/** Speichert den Text und macht den Plan zum geltenden, ohne Text den nächsten. `opened` ist der Stand beim Öffnen, null beim ersten Plan. */
export function saveMealPlan(opened: MealPlan | null, content: string) {
  const plans = fullLibrary(state).meal_plans ?? [];
  const now = opened && plans.find((x) => x.id === opened.id);
  const next: MealPlan = { ...(now ?? opened ?? { id: uid(), name: t('myMealPlan'), order: 0 }), content, active: true };
  // Inzwischen auch woanders geändert: Der andere Text bleibt als weiterer Plan.
  const theirs = now && hasPlanText(now) && now.content !== opened.content && now.content !== content ? [{ ...now, id: uid(), active: false }] : [];
  savePlans([next, ...theirs, ...plans.filter((x) => x.id !== next.id).map((x) => ({ ...x, active: false }))]);
}

/** Der geltende Plan bleibt, andere kommen dazu. Derselbe Text nicht doppelt. */
function adoptPlans(guest: Library, account: Library) {
  const own = account.meal_plans ?? [];
  const added = (guest.meal_plans ?? []).filter((x) => hasPlanText(x) && !own.some((y) => y.content.trim() === x.content.trim())).map((x) => {
    const here = own.find((y) => y.id === x.id);
    if (!here) return x;
    // Ein geleerter bekommt seinen Text zurück, ein inzwischen geänderter bleibt.
    return hasPlanText(here) ? { ...x, id: uid() } : { ...here, content: x.content, active: x.active };
  });
  const kept = own.filter((x) => !added.some((y) => y.id === x.id));
  if (added.length) savePlans([...kept, ...added.map((x) => (mealPlanOf(account) ? { ...x, active: false } : x))]);
}

export const products = () => storage.products(state.scope);
/** Beim nächsten Scan geht es damit gleich zur Menge, auch mit berichtigten Werten und offline. */
export const rememberProduct = (code: string, food: string) => storage.saveProducts(state.scope, { ...storage.products(state.scope), [code]: food });

export const chosenGoals = (s: AppState) => goalsOf(fullLibrary(s), s.prefs.startGoalsChosen?.includes(s.scope));

export function saveNutritionGoals(goals: GoalValues) {
  const now = fullLibrary(state).nutrition_goals?.[0];
  const chosen = (state.prefs.startGoalsChosen ?? []).filter((x) => x !== state.scope);
  if (isStartGoals(goals)) updatePrefs({ startGoalsChosen: [...chosen, state.scope] });
  if (!same(goals, now?.goals)) saveItem('nutrition_goals', { ...now, id: GOALS_ID, goals });
}

export const pickCreated = (created: string | null) => set({ created });

/** Leere Sätze im laufenden Training passen nach einem neuen Typ nicht mehr. */
function refreshCurrent(from: string, to: string) {
  const { current } = state;
  if (!current) return;
  const library = fullLibrary(state);
  setCurrent({
    ...current,
    exercises: current.exercises.map((e) =>
      e.exId === from && !isStarted(e) ? keyed(prepareEntry(library, current, { ...e, exId: to, sets: [] }, unitOf(state))) : e),
  });
}

const templateById = (id: string) => fullLibrary(state).templates.find((x) => x.id === id);

export const draftActions = {
  /** Ohne ID eine neue Vorlage */
  open(id?: string) {
    const saved = (id && templateById(id)) || null;
    const draft = saved ?? { id: uid(), name: '', type: 'training', exerciseIds: [] };
    set({ draft, draftBase: saved, draftOpened: draft });
  },
  /** Öffnet eine Vorlage mit geänderten Übungen. Gespeichert wird erst im Formular. */
  openWith(id: string, { exerciseIds, targets }: Pick<Template, 'exerciseIds' | 'targets'>) {
    const saved = templateById(id);
    if (!saved) return;
    const draft = { ...saved, exerciseIds, targets };
    set({ draft, draftBase: saved, draftOpened: draft });
  },
  openCopy(id: string) {
    const source = templateById(id);
    if (!source) return;
    const draft = { ...source, id: uid(), name: t('copyOf', { name: source.name }) };
    set({ draft, draftBase: null, draftOpened: draft });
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
  /** Hat hier jemand etwas eingegeben? Nur dann fragt „Abbrechen“ nach. */
  touched: () => !!state.draft && !same(tidy(state.draft), tidy(state.draftOpened ?? state.draft)),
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

/** Fügt eine geteilte Vorlage oder ein geteiltes Programm hinzu. false = Es war schon alles da. */
export function addShared(shared: Shared): boolean {
  const library = fullLibrary(state);
  const { exercises, templates, program } = sharedItems(library, shared, uid);
  if (!isReady(state) || (!templates.length && !program)) return false;
  saveItems([
    ...exercises.filter((x) => !findExercise(library, x.exercise.id)).map((x): Change => ['exercises', x.exercise]),
    ...withFlags(library, Object.fromEntries(exercises.map((x) => [x.exercise.id, x.flags]))),
  ]);
  // Der Bereich einer Vorlage folgt aus ihren Übungen, die müssen dafür schon da sein.
  saveItems([...templates.map((x): Change => ['templates', tidy(x)]), ...(program ? [['programs', program] as Change] : [])]);
  return true;
}

export const programActions = {
  /** Speichert das Formular. Geschrieben wird nur, was seit `before` geändert wurde. */
  save(id: string | null, before: ProgramForm, form: ProgramForm) {
    const library = fullLibrary(state);
    const old = library.programs.find((x) => x.id === id);
    const key = id ?? uid();
    const next = old ? mergeItem(programOf(before, key, old), programOf(form, key, old), old) : programOf(form, key);
    const active = library.profile.activeProgramId;
    saveItems([
      ...(old && same(fromProgram(next), fromProgram(old)) ? [] : [['programs', next] as Change]),
      ...(form.active === before.active ? [] : activate(library, form.active ? key : active === key ? null : active)),
    ]);
  },
  remove(id: string) {
    const library = fullLibrary(state);
    if (library.profile.activeProgramId === id) saveItems(activate(library, null));
    deleteItem('programs', id);
  },
};

const activate = (library: Library, activeProgramId: string | null): Change[] =>
  library.profile.activeProgramId === activeProgramId ? [] : [['profiles', { ...profileFields(library), id: PROFILE_ID, activeProgramId }]];

/** Zielwerte entfernter Übungen fallen weg, der Bereich folgt aus den Übungen. */
function tidy(x: Template): Template {
  const targets = Object.fromEntries(Object.entries(x.targets ?? {}).filter(([id]) => x.exerciseIds.includes(id)));
  return { ...x, name: x.name.trim(), targets: Object.keys(targets).length ? targets : null, domain: templateDomain(fullLibrary(state), x) };
}

/* ---- Konto (benutzt von account.ts) ---- */

/** Vor dem Hochladen festhalten, was losgeschickt wird, falls die Antwort ausbleibt. */
export function editSending(edits: Edit[], sent: (e: Edit) => Edit['sent']) {
  setEdits(state.edits.map((e) => {
    const out = editFor(edits, e.table, e.id);
    return out ? { ...e, sent: sent(out) } : e;
  }));
}

/** Erst in die Kontokopie übernehmen, dann aus der Warteschlange nehmen. */
export function editsSaved(done: (readonly [Edit, Edit['item']])[]) {
  if (!done.length) return;
  saveLibrary(done.reduce((library, [sent, saved]) => withSaved(library, sent.table, sent.id, saved), state.library), state.lastSync);
  setEdits(done.reduce((edits, [sent, saved]) => settleEdit(edits, sent, saved), state.edits));
}

export function editSaved(sent: Edit, saved: Edit['item']) {
  if (sent.table === 'workouts') {
    // Der Stand im Konto zählt jetzt auch dann, wenn das Training selbst noch auf das Hochladen gewartet hat.
    setLocalWorkouts(state.localWorkouts.filter((w) => w.id !== sent.id));
    // Zurückgeholt wird es nur mit einem neueren Stempel als dem im Konto.
    const { pastUndo } = state;
    if (saved && pastUndo?.before.id === sent.id) {
      const updated_at = Math.max(pastUndo.before.updated_at ?? 0, saved.updated_at ?? 0);
      set({ pastUndo: { ...pastUndo, before: { ...pastUndo.before, updated_at } } });
    }
  }
  editsSaved([[sent, saved]]);
}

export function setLocalWorkouts(localWorkouts: Workout[]) {
  storage.saveLocalWorkouts(state.scope, localWorkouts);
  set({ localWorkouts });
}

/** Ein fertiges Training, das nicht über `current` lief, zum Beispiel ein Lauf */
export const addWorkout = (workout: Workout) => setLocalWorkouts([...state.localWorkouts.filter((w) => w.id !== workout.id), workout]);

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

/** Für Zustand außerhalb dieser Datei (run.ts, steps.ts), der auch am Konto hängt */
export const scopeHooks = {
  /** Kurz vor dem Wechsel, `scope` ist noch das alte */
  left: [] as (() => void)[],
  /** Kurz bevor alles zu diesem Konto vom Gerät verschwindet */
  forgotten: [] as ((scope: string) => void)[],
  /** Ohne Konto Entstandenes ist jetzt im Konto */
  adopted: [] as (() => void)[],
};

export function switchScope(scope: string) {
  if (scope === state.scope) return;
  scopeHooks.left.forEach((f) => f());
  workoutActions.skipRest();
  storage.saveScope(scope);
  set({ ...load(scope), ...NO_DRAFTS, sync: 'idle' });
  if (!state.prefs.welcomed) updatePrefs({ welcomed: true });
}

/** Nach dem Löschen des Kontos: weiter ohne Konto, von diesem bleibt nichts auf dem Gerät. */
export function forgetScope(scope: string) {
  if (scope === GUEST) return;
  switchScope(GUEST);
  scopeHooks.forgotten.forEach((f) => f(scope));
  storage.forget(scope);
  // Die gewählten Stangen hängen an Übungen, auch an gelöschten. Die Figur war eine persönliche Wahl.
  updatePrefs({ bars: undefined, plates: undefined, figure: undefined, startGoalsChosen: state.prefs.startGoalsChosen?.filter((x) => x !== scope) });
}

/** Trainings, die ohne Konto entstanden sind. */
export const guestWorkouts = () => (state.scope === GUEST ? [] : storage.localWorkouts(GUEST));

/** Gleicher Name heißt gleiches Supplement. Dann gelten die Angaben im Konto, und nur die Haken kommen dazu. */
function adoptSupplements(guest: Library, account: Library) {
  const target = new Map((guest.supplements ?? []).map((x) => [x.id, account.supplements?.find((y) => y.id === x.id) ?? account.supplements?.find((y) => fold(y.name) === fold(x.name)) ?? x]));
  // Zwei Gleichnamige am selben Tag sind im Konto ein Haken.
  const adopted = (guest.supplement_log ?? []).flatMap((x): SupplementLog[] => {
    const suppId = target.get(x.suppId)?.id;
    return suppId && x.taken && !intakesOf(account, suppId).days.has(x.date) ? [{ ...x, id: logId(suppId, x.date), suppId }] : [];
  });
  const logs = [...new Map(adopted.map((x) => [x.id, x])).values()];
  // Übernommene Haken sind vom Vorrat im Konto nie abgezogen worden.
  const counted = (x: Supplement): Supplement => ({ ...x, dose: { ...x.dose, takenThen: x.dose.takenThen + logs.filter((l) => l.suppId === x.id).length } });
  saveItems([
    ...[...target.values()].filter((x) => !account.supplements?.includes(x) || (x.dose.stock && logs.some((l) => l.suppId === x.id)))
      .map((x): Change => ['supplements', account.supplements?.includes(x) ? counted(x) : x]),
    ...logs.map((x): Change => ['supplement_log', x]),
  ]);
}

/** Einträge kommen dazu. Lebensmittel und Richtwerte nur, wenn sie im Konto niemand selbst angelegt oder geändert hat. */
function adoptNutrition(guest: Library, account: Library, goals: GoalValues | null) {
  // Ein Startlebensmittel mit den Werten der eigenen Packung ersetzt das unveränderte im Konto.
  const corrected = (guest.food_library ?? []).flatMap((x): Food[] => {
    const theirs = foodNamed(account, x.name);
    const original = theirs && START_FOODS.find((y) => fold(y.name) === fold(x.name));
    return original && same(theirs.per, original.per) && !same(x.per, original.per) ? [{ ...theirs, per: x.per }] : [];
  });
  saveItems([
    ...corrected.map((x): Change => ['food_library', x]),
    ...(goals && !chosenGoals(state) ? [['nutrition_goals', { ...account.nutrition_goals?.[0], id: GOALS_ID, goals }] as Change] : []),
    ...(guest.food_library ?? []).filter((x) => !START_FOODS.some((y) => y.id === x.id && y.name === x.name && same(y.per, x.per)) && !foodNamed(account, x.name))
      // Aus der Startliste und umbenannt: Unter ihrer Kennung steht im Konto noch das Original.
      .map((x): Change => ['food_library', START_FOODS.some((y) => y.id === x.id) ? { ...x, id: uid(), custom: true } : x]),
    ...(guest.nutrition_logs ?? []).map((x): Change => ['nutrition_logs', x]),
  ]);
}

function missingFrom<T extends { id: string }>(list: T[] | undefined, own: { id: string }[] | undefined): T[] {
  const known = new Set(own?.map((x) => x.id));
  return (list ?? []).filter((x) => !known.has(x.id));
}

/** Übernimmt auf Wunsch alles, was ohne Konto entstanden ist, ins angemeldete Konto. */
export function adoptGuest() {
  const workouts = guestWorkouts();
  const edits = state.scope === GUEST ? [] : storage.edits(GUEST);
  if (!(workouts.length || edits.length) || !isReady(state)) return;
  const all = applyEdits(emptyLibrary(), edits);
  const account = fullLibrary(state);
  // Was aus einer Sicherung kommt und hier nie geändert wurde, überschreibt den Stand im Konto nicht.
  const loaded = new Set(edits.filter((e) => e.addOnly).map((e) => `${e.table}:${e.id}`));
  const newer = <K extends 'templates' | 'programs' | 'measurements' | 'nutrition_logs'>(table: K) =>
    (all[table] ?? []).filter((x) => !(loaded.has(`${table}:${x.id}`) && account[table]?.some((y) => y.id === x.id))) as NonNullable<Library[K]>;
  const guest: Library = {
    ...all, templates: newer('templates'), programs: newer('programs'), measurements: newer('measurements'), nutrition_logs: newer('nutrition_logs'),
  };
  adoptLibrary(guest, workouts, new Set([
    ...edits.filter((e) => e.table === 'exercises').map((e) => e.id),
    ...guestFlagged(edits),
    ...guest.templates.flatMap((x) => x.exerciseIds),
    ...workouts.flatMap((w) => w.exercises.flatMap((e) => e.exId ?? [])),
  ]), goalsOf(guest, state.prefs.startGoalsChosen?.includes(GUEST)));
  storage.saveLocalWorkouts(GUEST, []);
  storage.saveEdits(GUEST, []);
  if (!Object.keys(storage.body(state.scope)).length) storage.saveBody(state.scope, storage.body(GUEST));
  storage.saveBody(GUEST, null);
  storage.saveProducts(state.scope, { ...storage.products(GUEST), ...storage.products(state.scope) });
  storage.saveProducts(GUEST, null);
  storage.moveMovement(GUEST, state.scope);
  if (!storage.music(state.scope)) storage.saveMusic(state.scope, storage.music(GUEST));
  storage.saveMusic(GUEST, '');
  set({ guestWaiting: 0 });
  scopeHooks.adopted.forEach((f) => f());
}

/** Fügt hinzu, was hier fehlt. Vorhandenes bleibt, Gleiches findet sich am Namen. */
function adoptLibrary(guest: Library, workouts: Workout[], used: Set<string>, goals: GoalValues | null, kept: string[] = []) {
  const account = fullLibrary(state);
  const { ids, added, filled } = adoptExercises(guest, used, account);
  kept.forEach((id) => ids.set(id, id));
  // Erst die Übungen: Bricht es hier ab, findet der nächste Versuch sie am Namen.
  saveItems([
    ...added.map(({ exercise }): Change => ['exercises', exercise]),
    ...filled.filter(({ exercise }) => !same(exercise.notes || null, findExercise(account, exercise.id)?.notes || null)).map(({ exercise }): Change => ['exercises', exercise]),
    ...withFlags(account, Object.fromEntries([...added, ...filled].filter((x) => Object.keys(x.flags).length).map((x) => [x.exercise.id, x.flags]))),
    ...guest.templates.map((x): Change => ['templates', adoptTemplate(x, ids)]),
    // Vorlagen behalten ihre Kennung, der Plan passt also unverändert.
    ...guest.programs.map((x): Change => ['programs', x]),
  ]);
  if (!account.profile.activeProgramId) saveItems(activate(fullLibrary(state), guest.profile.activeProgramId));
  saveItems((guest.measurements ?? []).map((m): Change => ['measurements', m]));
  // Vor den Trainings: Deren Einheiten zeigen auf die Sportart.
  const sports = adoptSports(guest.sports ?? [], account.sports ?? []);
  saveItems(sports.added.map((x): Change => ['sports', x]));
  adoptSupplements(guest, account);
  adoptNutrition(guest, account, goals);
  adoptPlans(guest, account);
  const goal = guest.profile.settings.weeklyGoal;
  if (goal && !account.profile.settings.weeklyGoal) saveWeeklyGoal(goal);
  saveWeekStatus((ws) => adoptAbsences(ws, absencesOf(guest), uid));
  const known = new Set(account.workouts.map((w) => w.id));
  setLocalWorkouts([...state.localWorkouts, ...workouts.filter((w) => !known.has(w.id)).map((w) => withSportIds(adoptWorkout(w, guest, ids), sports.ids))]);
}

/** Was diese App zu einer Sicherung beiträgt */
export const backupOf = (s: AppState): Backup => ({ library: fullLibrary(s), body: storage.body(s.scope), unit: unitOf(s) });

/**
 * Liest eine Sicherung ein und gibt zurück, wie viele Einträge dazukamen. Was es unter
 * derselben Kennung schon gibt, bleibt, wie es hier ist, auch wenn es inzwischen anders heißt.
 */
export function importBackup({ library, body, unit }: Backup, at = Date.now()): number {
  if (!isReady(state)) return 0;
  const now = fullLibrary(state);
  // Dieselbe Übung, auch wenn sie hier inzwischen anders heißt oder einen anderen Typ hat. Eine
  // unberührte Startübung darf dagegen Muskeln und Notizen aus der Datei bekommen.
  const untouched = (id: string) => {
    const [here, start] = [now.exercises, START_EXERCISES].map((list) => list.find((y) => y.id === id));
    return !!here && here.name === start?.name && !here.notes && !now.profile.exerciseFlags[id];
  };
  const kept = library.exercises.filter((x) => {
    const here = now.exercises.find((y) => y.id === x.id);
    const start = START_EXERCISES.find((y) => y.id === x.id);
    if (!here || untouched(x.id)) return false;
    return !start || fold(x.name) === fold(start.name) || fold(x.name) === fold(here.name);
  }).map((x) => x.id);
  const used = usedExercises(library);
  kept.forEach((id) => used.delete(id));
  const foods = (library.food_library ?? []).filter((x) => {
    const start = START_FOODS.find((y) => y.id === x.id);
    const here = now.food_library?.find((y) => y.id === x.id);
    return !here || (start && (here.name === start.name || x.name !== start.name));
  });
  const added: Library = {
    ...library,
    templates: missingFrom(library.templates, now.templates),
    programs: missingFrom(library.programs, now.programs),
    // Ein hier beendetes Programm fängt nicht von selbst wieder an.
    profile: now.programs.some((x) => x.id === library.profile.activeProgramId) ? { ...library.profile, activeProgramId: null } : library.profile,
    measurements: missingFrom(library.measurements, now.measurements),
    nutrition_logs: missingFrom(library.nutrition_logs, now.nutrition_logs),
    food_library: foods,
    meal_plans: missingFrom(library.meal_plans, now.meal_plans?.filter(hasPlanText)),
  };
  // Der neue Stempel (`at`) lässt ein im Konto gelöschtes Training wieder zu: Das ist hier ausdrücklich gewünscht.
  const workouts = library.workouts.map((w) => ({
    ...w,
    updated_at: at,
    // Eigene Kategorien der Web-App legt diese App nicht an. Der Typ bleibt so an der Übung stehen.
    exercises: w.exercises.map((e) => (e.exType || !e.isCustom ? e : { ...e, exType: entryType(library, e) })),
  }));
  // Typ, Archiv und Muskeln vorweg: Dann findet sich die Übung auch mit geändertem Typ.
  const flags = library.profile.exerciseFlags;
  const plain = library.exercises.filter((x) => flags[x.id] && untouched(x.id) && x.name === findExercise(now, x.id)?.name);
  if (plain.length) saveItems(withFlags(now, Object.fromEntries(plain.map((x) => [x.id, flags[x.id]]))));
  const before = new Set(state.edits.map((e) => `${e.table}:${e.id}`));
  const removed = new Set(state.edits.filter((e) => e.table === 'workouts' && !e.item).map((e) => e.id));
  adoptLibrary(added, workouts, used, goalsOf(library, false), kept);
  setEdits(state.edits.map((e) => (e.base || e.table === 'profiles' || before.has(`${e.table}:${e.id}`) ? e : { ...e, addOnly: true })));
  // Das Löschen wartet noch auf den Abgleich: Es wird durch das Training ersetzt, sonst verschwände es gleich wieder.
  const back = state.localWorkouts.filter((w) => removed.has(w.id));
  if (back.length) {
    setLocalWorkouts(state.localWorkouts.filter((w) => !removed.has(w.id)));
    saveItems(back.map((w): Change => ['workouts', w]));
  }
  if (!Object.keys(storage.body(state.scope)).length) storage.saveBody(state.scope, body);
  if (unit && !state.prefs.unit && !now.profile.settings.unit) updatePrefs({ unit });
  return sizeOf(fullLibrary(state)) - sizeOf(now);
}
