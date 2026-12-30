// Was auf dem Bild zum Teilen steht. Gewichte und Strecke nur, wenn die Person sie dazunimmt.
import { absenceOn, dayKey, started } from './ease';
import { bestMoment, type Moment } from './glow';
import type { Library, Workout } from './types';

export interface ShareOptions {
  weights: boolean;
  route: boolean;
}
export const NOTHING_EXTRA: ShareOptions = { weights: false, route: false };

/** Wie auf den Karten nach dem Training: nichts zu feiern, wenn jemand krank war oder bewusst leichter trainiert hat. */
export function shareMoment(lib: Library, workout: Workout): Moment | null {
  const mode = absenceOn(lib, dayKey(started(workout)))?.mode;
  if (mode === 'sick' || mode === 'deload' || workout.exercises.some((e) => e.eased)) return null;
  return bestMoment(lib, workout);
}

/** Verrät dieser Moment ein Gewicht? */
export const hasWeight = (moment: Moment | null): boolean =>
  !!moment && (moment.kind === 'record' ? moment.record.kind === 'weight' : moment.metric === 'weight' || moment.weight != null);
