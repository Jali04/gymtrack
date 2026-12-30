import { numberText, type Lang } from '../core/format';
import { newHealthRuns, runWorkout, type HealthRun } from '../core/run';
import type { Library, Workout } from '../core/types';
import { t } from '../lib/i18n';

/** „5,21 km“, immer mit zwei Stellen, damit beim Laufen nichts springt */
export function distanceText(meters: number, lang: Lang): string {
  const km = (Math.floor(meters / 10) / 100).toFixed(2);
  return `${lang === 'de' ? km.replace('.', ',') : km} km`;
}
export const paceLabel = (pace: string) => `${pace || '–:––'} /km`;

const HEALTH = 'health:';
/** Läufe aus Apple Health als Zeilen für den Verlauf. Gespeichert werden sie dabei nicht. */
export const healthRows = (library: Library, runs: HealthRun[], current: Workout | null = null): Workout[] =>
  newHealthRuns(library, runs, current).map((run) => ({ ...runWorkout(library, run, t('run')), id: HEALTH + run.id }));
export const healthId = (workout: Workout) => (workout.id.startsWith(HEALTH) ? workout.id.slice(HEALTH.length) : null);

/** Summe aller Läufe eines Trainings: „5,2 km · 28:10 · 5:25 /km“ */
export function runDetails(workout: Workout, lang: Lang): string[] {
  const sets = workout.exercises.flatMap((e) => e.sets);
  // Mehrere Abschnitte: Die Einzelheiten stehen auf der Seite dahinter.
  const km = sets.reduce((sum, s) => sum + (Number(s.km) || 0), 0);
  const one = sets.length === 1 ? sets[0] : null;
  return [km ? `${numberText(km, lang)}\u00a0km` : '', one?.time ?? '', one?.pace ? `${one.pace}\u00a0/km` : ''].filter(Boolean);
}
