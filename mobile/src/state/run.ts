// Der laufende Lauf. GPS läuft nur zwischen „Starten“ und „Pause“ oder „Beenden“.
// Die Strecke bleibt auf dem Gerät. Ins Training kommen Kilometer, Zeit und Tempo.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { clock } from '../core/format';
import {
  activeMs, idleSince, isPaused, newRun, pauseRun, resumeRun, routeOf, runPace, runWorkout, trackOf, type FinishedRun, type Point, type Run, type Track,
} from '../core/run';
import type { Workout } from '../core/types';
import { uid } from '../core/workout';
import { distanceText, paceLabel } from '../features/run';
import { t } from '../lib/i18n';
import { movement, type LocationAnswer } from '../lib/movement';
import { storage } from './storage';
import { addWorkout, fullLibrary, getState, isReady, langOf, scopeHooks } from './store';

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
    state = { scope, run, track: run && trackOf(run, []), last: null, loading: !!run };
    points = [];
    if (run) void restore(scope, run);
  }
  return state;
}
export const getRun = current;
export const useRun = () => useSyncExternalStore(subscribe, current, current);

function set(run: Run | null, save = true, loading = current().loading) {
  const { scope } = current();
  if (save) storage.saveRun(scope, run);
  state = { scope, run, track: run && trackOf(run, points), last: run ? points.at(-1) ?? null : null, loading: loading && !!run };
  listeners.forEach((f) => f());
}

// Nacheinander, sonst bleibt nach „Start, Beenden“ eine Anzeige stehen oder GPS an.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(job: () => Promise<T>): Promise<T | undefined> {
  const next = queue.then(job).catch(() => undefined);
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
function pause(at = Date.now()) {
  const { run } = current();
  if (!run || isPaused(run)) return;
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
  checkIdle();
  const now = current().run;
  if (now && !isPaused(now) && !(await enqueue(() => movement!.startRun(now.id).then(() => true)))) pause();
  show(true);
}

function checkIdle() {
  const { run, track, loading } = current();
  if (loading) return;
  const since = run && track && idleSince(run, track);
  if (since != null) pause(since);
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
movement?.addListener('onDenied', () => pause());
AppState.addEventListener('change', (now) => {
  if (now !== 'active') return;
  checkIdle();
  if (current().run) show(true);
});

export const runActions = {
  /** Fragt beim ersten Mal nach dem Standort. */
  async start(): Promise<LocationAnswer | 'failed'> {
    if (!movement || !isReady(getState())) return 'failed';
    const { scope, run: running } = current();
    if (running) return 'granted';
    const answer = await movement.askLocation().catch(() => 'failed' as const);
    if (answer !== 'granted') return answer;
    // Die Frage kann gedauert haben, und ein doppelter Tipp soll keinen zweiten Lauf anlegen.
    if (current().scope !== scope || current().run) return current().run ? 'granted' : 'failed';
    points = [];
    const run = newRun();
    set(run);
    if (!(await enqueue(() => movement!.startRun(run.id).then(() => true)))) {
      if (current().run?.id === run.id) set(null);
      return 'failed';
    }
    show(true);
    return 'granted';
  },
  pause: () => pause(),
  async resume(): Promise<boolean> {
    const { run } = current();
    if (!movement || !run || !isPaused(run)) return false;
    set(resumeRun(run));
    if (!(await enqueue(() => movement!.startRun(run.id).then(() => true)))) {
      pause();
      return false;
    }
    show(true);
    return true;
  },
  /** Speichert den Lauf als Training. Erst das Training, dann die Strecke, dann erst aufräumen. */
  finish(): Workout | null {
    if (current().loading) return null;
    pause();
    const { scope, run, track } = current();
    if (!run || !track) return null;
    const workout = saveRun({
      id: run.id, startTime: run.startedAt, endTime: run.segments.at(-1)?.to ?? Date.now(), seconds: Math.round(activeMs(run) / 1000), meters: track.meters,
    });
    storage.saveRoute(scope, run.id, routeOf(track));
    clear(run.id);
    return workout;
  },
  discard() {
    const { run } = current();
    if (run) clear(run.id);
  },
};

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
/** Ein Lauf aus Apple Health kommt nur auf Tippen ins Training und damit ins Konto. */
export const adoptHealthRun = (run: FinishedRun): Workout => saveRun({ ...run, id: uid() });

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
  // Wurde ein Lauf gelöscht, braucht auch seine Strecke niemand mehr. „Rückgängig“ gibt es nach dem Neustart nicht mehr.
  if (isReady(s)) storage.keepRoutes(s.scope, new Set(fullLibrary(s).workouts.map((w) => w.id)));
}
