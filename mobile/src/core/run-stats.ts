// Zahlen für die Laufseite. Alles kommt aus dem Verlauf und den Strecken auf diesem Gerät, gespeichert wird nichts.
import { started } from './ease';
import { inArea, type Area } from './exercises';
import { JUMP_WINDOW_MS, MAX_JUMP } from './glow';
import { secondsOf, weekStart } from './progress';
import { hasSetFor, isRunEntry, type Route } from './run';
import type { Domain, Library, Workout } from './types';

export interface DoneRun {
  workout: Workout;
  km: number;
  secs: number;
}

const round = (km: number) => Math.round(km * 100) / 100;

/** Jedes Training, in dem gelaufen wurde, neueste zuerst. Mehrere Abschnitte zählen zusammen. */
export function doneRuns(lib: Library): DoneRun[] {
  return lib.workouts.flatMap((workout) => {
    const sets = workout.exercises.filter((e) => isRunEntry(lib, e)).flatMap((e) => e.sets);
    const km = round(sets.reduce((sum, s) => sum + (Number(s.km) || 0), 0));
    const secs = sets.reduce((sum, s) => sum + secondsOf(s), 0);
    return km || secs ? [{ workout, km, secs }] : [];
  }).sort((a, b) => started(b.workout) - started(a.workout));
}

export interface RunWeek {
  /** Montag, 0 Uhr */
  start: number;
  runs: number;
  km: number;
  secs: number;
}

const WEEKS = 8;

/** Die letzten acht Wochen, die laufende am Ende */
export function runWeeks(runs: DoneRun[], now: number): RunWeek[] {
  return Array.from({ length: WEEKS }, (_, i) => {
    const start = weekStart(now, WEEKS - 1 - i);
    const end = weekStart(start, -1);
    const own = runs.filter(({ workout }) => started(workout) >= start && started(workout) < end);
    return { start, runs: own.length, km: round(own.reduce((sum, r) => sum + r.km, 0)), secs: own.reduce((sum, r) => sum + r.secs, 0) };
  });
}

/** Strecken in vollen Kilometern, für die es eine Bestzeit gibt */
export const BEST_KM = [1, 5, 10] as const;

export interface BestTime {
  km: number;
  secs: number;
  workout: Workout;
}

/**
 * Schnellste Kilometer am Stück. Es zählen nur volle Kilometer, die dieses Gerät gemessen hat:
 * Aus einer eingetippten Gesamtzeit lässt sich keine Teilstrecke ablesen, und hochgerechnet wird nichts.
 */
export function bestTimes(runs: DoneRun[], routes: { workoutId: string; route: Route }[]): BestTime[] {
  const byId = new Map(runs.map((r) => [r.workout.id, r.workout]));
  return BEST_KM.flatMap((km) => {
    let best: BestTime | null = null;
    for (const { workoutId, route } of routes) {
      const workout = byId.get(workoutId);
      // Wurde der Lauf im Verlauf gelöscht, zählt auch seine Zeit nicht mehr.
      if (!workout || !hasSetFor(route, workout)) continue;
      for (let i = 0; i + km <= route.splits.length; i++) {
        const secs = route.splits.slice(i, i + km).reduce((sum, s) => sum + s, 0);
        if (!best || secs < best.secs) best = { km, secs, workout };
      }
    }
    return best ?? [];
  });
}

const RECENT_MS = 3 * 86_400_000;
/** Bei kurzen Strecken sind 10 % nur ein paar Schritte. */
const MIN_JUMP_KM = 0.5;

/** Der letzte Lauf war deutlich länger als alles in den 30 Tagen davor. Ohne Vergleich sagt die App nichts. */
export function jumpedFar([last, ...before]: DoneRun[], now: number): boolean {
  if (!last || now - started(last.workout) > RECENT_MS) return false;
  const longest = Math.max(0, ...before.filter((r) => started(last.workout) - started(r.workout) <= JUMP_WINDOW_MS).map((r) => r.km));
  return longest > 0 && last.km > longest * MAX_JUMP && last.km - longest >= MIN_JUMP_KM;
}

export type HistoryArea = Area | 'run';
/** Filter im Verlauf. Ein Training, in dem nur gelaufen wurde, steht unter „Laufen“ und nicht zusätzlich unter „Kraft“. */
export function inHistory(lib: Library, workout: Workout, domain: Domain, area: HistoryArea): boolean {
  const runs = workout.exercises.filter((e) => isRunEntry(lib, e)).length;
  if (area === 'run') return runs > 0;
  return inArea(domain, area) && !(area === 'gym' && runs > 0 && runs === workout.exercises.length);
}
