// Der laufende Lauf. GPS läuft nur zwischen „Starten“ und „Pause“ oder „Beenden“.
// Die Strecke bleibt auf dem Gerät. Ins Training kommen Kilometer, Zeit und Tempo.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { clock } from '../core/format';
import {
  activeMs, hasSetFor, idleSince, isPaused, newHealthRuns, newRun, pauseRun, resumeRun, routeOf, runPace, runWorkout, trackOf, type FinishedRun, type HealthRun, type Point, type Run, type RunTarget, type Track,
} from '../core/run';
import type { Workout } from '../core/types';
import { uid } from '../core/workout';
import { distanceText, paceLabel } from '../features/run';
import { t } from '../lib/i18n';
import { movement, type LocationAnswer } from '../lib/movement';
import { storage } from './storage';
import { addWorkout, fullLibrary, getState, isReady, langOf, scopeHooks, useApp, workoutActions } from './store';

/** So oft bekommt der Sperrbildschirm neue Zahlen. Die Zeit zählt iOS dort selbst. */
const SHOW_MS = 5000;

export interface RunState {
  scope: string;
  run: Run | null;
  track: Track | null;
  /** Letzter Punkt, auch ein ungenauer: Daran sieht man, ob GPS schon Empfang hat. */
  last: Point | null;
  /** Nach einem Neustart: Die Punkte von vorher werden noch gelesen. Bis dahin stimmt die Strecke nicht. */
  loading: boolean;
  /** Warum die App selbst pausiert hat */
  why: 'idle' | 'denied' | null;
}

let state: RunState | null = null;
let points: Point[] = [];
let shownAt = 0;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

function current(): RunState {
  const { scope } = getState();
  if (state?.scope !== scope) {
    const run = storage.run(scope);
    state = { scope, run, track: run && trackOf(run, []), last: null, loading: !!run, why: null };
    points = [];
    if (run) void restore(scope, run);
  }
  return state;
}
export const getRun = current;
export function useRun(): RunState {
  // Beim Kontowechsel meldet sich nur der App-Zustand. Ohne ihn bliebe der Lauf des alten Kontos stehen.
  useApp((s) => s.scope);
  return useSyncExternalStore(subscribe, current, current);
}

function set(run: Run | null, save = true, loading = current().loading) {
  const { scope, why } = current();
  if (save) storage.saveRun(scope, run);
  state = { scope, run, track: run && trackOf(run, points), last: run ? points.at(-1) ?? null : null, loading: loading && !!run, why: run && isPaused(run) ? why : null };
  listeners.forEach((f) => f());
}

// Nacheinander, sonst bleibt nach „Start, Beenden“ eine Anzeige stehen oder GPS an.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T | undefined> {
  // Ohne das Ergebnis davor: Zu viele Argumente lehnt das native Modul ab.
  const next = queue.then(() => job()).catch(() => undefined);
  queue = next;
  return next;
}

function show(force = false) {
  const now = Date.now();
  if (!movement || (!force && now - shownAt < SHOW_MS)) return;
  shownAt = now;
  const native = movement;
  const { run, track } = current();
  if (!run) return void enqueue(() => native.hideRun());
  const ms = activeMs(run, now);
  const lang = langOf(getState());
  const meters = track?.meters ?? 0;
  void enqueue(() => native.showRun(
    t(isPaused(run) ? 'runPaused' : 'run'), isPaused(run) ? null : now - ms, clock(ms / 1000), distanceText(meters, lang), paceLabel(runPace(meters, ms / 1000)),
  ));
}

/** Hält an, auf Wunsch rückwirkend. GPS geht dabei aus. */
function pause(at = Date.now(), why: RunState['why'] = null) {
  const { run } = current();
  if (!run || isPaused(run)) return;
  state = { ...current(), why };
  set(pauseRun(run, at));
  if (movement) void enqueue(movement.stopRun);
  show(true);
}

/** Nach einem Neustart: Lief der Lauf bis eben, geht er weiter. Sonst steht er ab der letzten Bewegung auf Pause. */
async function restore(scope: string, run: Run) {
  if (!movement) return set(run, false, false);
  const saved = await movement.runPoints(run.id).catch((): Point[] => []);
  if (current().scope !== scope || current().run?.id !== run.id) return;
  // Während des Lesens können neue Punkte angekommen sein.
  const newest = saved.at(-1)?.[0] ?? 0;
  points = [...saved, ...points.filter((p) => p[0] > newest)];
  set(current().run, false, false);
  checkIdle(false);
  if (current().run && !isPaused(current().run!)) {
    // „Einmal erlauben“ gilt nach dem Neustart nicht mehr. Dann fragt iOS hier noch einmal.
    const answer = await movement.askLocation().catch(() => 'failed' as const);
    if (current().scope !== scope || current().run?.id !== run.id) return;
    if (answer !== 'granted') pause(Date.now(), 'denied');
  }
  const now = current().run;
  if (now && !isPaused(now) && !(await enqueue(() => movement!.startRun(now.id).then(() => true)))) pause();
  show(true);
}

function checkIdle(alive = true) {
  const { run, track, loading } = current();
  if (loading) return;
  const since = run && track && idleSince(run, track, Date.now(), alive);
  if (since != null) pause(since, 'idle');
}

movement?.addListener('onPoints', ({ points: fresh }) => {
  const { run } = current();
  if (!run || isPaused(run)) return;
  points = [...points, ...fresh];
  set(run, false);
  checkIdle();
  show();
});
// Standort während des Laufs entzogen
movement?.addListener('onDenied', () => pause(Date.now(), 'denied'));
AppState.addEventListener('change', (now) => {
  if (now !== 'active') return;
  checkIdle();
  if (current().run) show(true);
});

export const runActions = {
  /** Fragt beim ersten Mal nach dem Standort. Mit `into` kommt der Lauf in das laufende Training. */
  async start(into?: RunTarget): Promise<LocationAnswer | 'failed'> {
    if (!movement || !isReady(getState())) return 'failed';
    const { scope, run: running } = current();
    if (running) return 'granted';
    const answer = await movement.askLocation().catch(() => 'failed' as const);
    if (answer !== 'granted') return answer;
    // Die Frage kann gedauert haben, und ein doppelter Tipp soll keinen zweiten Lauf anlegen.
    if (current().scope !== scope || current().run) return current().run ? 'granted' : 'failed';
    points = [];
    const run = newRun(Date.now(), into);
    set(run);
    if (!(await enqueue(() => movement!.startRun(run.id).then(() => true)))) {
      if (current().run?.id === run.id) set(null);
      return 'failed';
    }
    workoutActions.skipRest();
    show(true);
    return 'granted';
  },
  pause: () => pause(),
  async resume(): Promise<LocationAnswer | 'failed'> {
    const { scope, run: paused } = current();
    if (!movement || !paused) return 'failed';
    // Die Erlaubnis kann seit dem Start weggefallen sein.
    const answer = await movement.askLocation().catch(() => 'failed' as const);
    if (answer !== 'granted') return answer;
    const { run } = current();
    if (current().scope !== scope || run?.id !== paused.id) return 'failed';
    if (!isPaused(run)) return 'granted';
    set(resumeRun(run));
    if (!(await enqueue(() => movement!.startRun(run.id).then(() => true)))) {
      pause();
      return 'failed';
    }
    workoutActions.skipRest();
    show(true);
    return 'granted';
  },
  /**
   * Speichert den Lauf als Training oder trägt ihn ins laufende ein („placed“).
   * Erst das Training, dann die Strecke, dann erst aufräumen. `rest`: danach darf eine Satzpause starten.
   */
  finish(rest = true): Workout | 'placed' | null {
    if (current().loading) return null;
    pause();
    const { scope, run, track } = current();
    if (!run || !track) return null;
    const done: FinishedRun = {
      id: run.id, startTime: run.startedAt, endTime: run.segments.at(-1)?.to ?? Date.now(), seconds: Math.round(activeMs(run) / 1000), meters: track.meters,
    };
    // Gibt es das Training nicht mehr, wird der Lauf ein eigenes. Verloren geht er nie.
    const placed = !!run.into && workoutActions.placeRun(done, run.into, rest);
    const workout = placed ? 'placed' : saveRun(done);
    storage.saveRoute(scope, placed ? `${run.into!.workoutId}/${run.id}` : run.id, routeOf(track));
    clear(run.id);
    return workout;
  },
  discard() {
    const { run } = current();
    if (run) clear(run.id);
  },
};

/** Der Lauf, der zum gerade laufenden Training gehört. Nicht beim Zeichnen aufrufen, der React-Compiler merkt sich das Ergebnis. */
export function runInWorkout(): Run | null {
  const { run } = current();
  return run?.into && run.into.workoutId === getState().current?.id ? run : null;
}

function clear(id: string) {
  points = [];
  set(null);
  if (movement) void enqueue(() => movement!.removeRun(id));
  show(true);
}

function saveRun(run: FinishedRun): Workout {
  const workout = runWorkout(fullLibrary(getState()), run, t('run'));
  addWorkout(workout);
  return workout;
}
/** Von Hand eingetragen, zum Beispiel vom Laufband */
export const logRun = (run: Omit<FinishedRun, 'id'>): Workout => saveRun({ ...run, id: uid() });
/** Ein Lauf aus Apple Health kommt nur auf Tippen ins Training und damit ins Konto. */
export const adoptHealthRun = (run: HealthRun): Workout | null =>
  (newHealthRuns(fullLibrary(getState()), [run], getState().current).length ? saveRun({ ...run, id: uid() }) : null);

// Vor dem Wechsel des Kontos anhalten. Der Lauf bleibt beim alten Konto und wartet dort.
scopeHooks.left.push(() => {
  pause();
  if (current().run && movement) void enqueue(movement.hideRun);
});
scopeHooks.forgotten.push((scope) => {
  const run = storage.run(scope);
  if (run && movement) void enqueue(() => movement!.removeRun(run.id));
});

/** Beim App-Start: laufenden Lauf fortsetzen, Reste entfernen. */
export function startRuns() {
  const s = getState();
  if (!current().run) show(true);
  // Endete die App beim Aufräumen, liegen noch Punkte ohne Lauf da. Pausierte Läufe anderer Konten bleiben.
  if (movement) void enqueue(() => movement!.keepRuns(storage.runIds()));
  // Wurde ein Lauf gelöscht, braucht auch seine Strecke niemand mehr. „Rückgängig“ gibt es nach dem Neustart nicht mehr.
  // Wartet das Löschen noch auf das Konto, kann das Training zurückkommen. So lange bleibt auch die Strecke.
  // Dasselbe gilt für einen Satz, der im Verlauf gelöscht wurde. Strecken im laufenden Training bleiben.
  if (!isReady(s)) return;
  const open = new Set([s.current?.id, ...s.edits.filter((e) => e.table === 'workouts').map((e) => e.id)]);
  const saved = new Map(fullLibrary(s).workouts.map((w) => [w.id, w]));
  storage.keepRoutes(s.scope, (id, route) => open.has(id) || (saved.has(id) && hasSetFor(route, saved.get(id)!)));
}
