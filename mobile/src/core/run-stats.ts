// Zahlen für die Laufseite. Alles kommt aus dem Verlauf und den Strecken auf diesem Gerät, gespeichert wird nichts.
import { measuredAt } from './body';
import { dayTime, started } from './ease';
import { entryDomain, inArea, type Area } from './exercises';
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
 * Schnellste aufeinanderfolgende Kilometer, Pausen sind abgezogen. Es zählen nur volle Kilometer, die dieses Gerät gemessen hat:
 * Aus einer eingetippten Gesamtzeit lässt sich keine Teilstrecke ablesen, und hochgerechnet wird nichts.
 */
export function bestTimes(runs: DoneRun[], routes: { workoutId: string; route: Pick<Route, 'splits' | 'doneAt'> }[]): BestTime[] {
  const byId = new Map(runs.map((r) => [r.workout.id, r]));
  return BEST_KM.flatMap((km) => {
    let best: BestTime | null = null;
    for (const { workoutId, route } of routes) {
      const run = byId.get(workoutId);
      // Wurde der Lauf im Verlauf gelöscht, zählt auch seine Zeit nicht mehr.
      // Dasselbe gilt für die Messung, wenn er dort auf eine kürzere Strecke korrigiert wurde.
      if (!run || !hasSetFor(route, run.workout) || route.splits.length > run.km) continue;
      for (let i = 0; i + km <= route.splits.length; i++) {
        const secs = route.splits.slice(i, i + km).reduce((sum, s) => sum + s, 0);
        if (!best || secs < best.secs) best = { km, secs, workout: run.workout };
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

/**
 * Wann ein von Hand eingetragener Lauf war: heute bis eben, sonst um die Mittagszeit.
 * Er beginnt nie vor dem gewählten Tag, denn danach richten sich Verlauf und Woche.
 */
export function runSpan(day: string, seconds: number, now: number): { startTime: number; endTime: number } {
  const endTime = measuredAt(day, now);
  return { startTime: Math.max(endTime - seconds * 1000, new Date(dayTime(day)).setHours(0, 0, 0, 0)), endTime };
}

export type HistoryArea = Area | 'run';
/** Filter im Verlauf. Unter „Kraft“ steht ein Training mit Lauf nur, wenn auch eine Kraftübung darin ist. */
export function inHistory(lib: Library, workout: Workout, domain: Domain, area: HistoryArea): boolean {
  const hasRun = workout.exercises.some((e) => isRunEntry(lib, e));
  if (area === 'run') return hasRun;
  if (area === 'gym' && hasRun) return workout.exercises.some((e) => !isRunEntry(lib, e) && entryDomain(lib, e, workout) === 'gym');
  return inArea(domain, area);
}
