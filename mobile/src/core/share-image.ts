// Was auf dem Bild zum Teilen steht. Gewichte, Strecke und Anstrengung nur, wenn die Person sie dazunimmt.
import { currentBreak, inDeload, started } from './ease';
import { bestMoment, type Moment } from './glow';
import type { Library, Workout } from './types';
import { easeInHint } from './workout';

export interface ShareOptions {
  weights: boolean;
  route: boolean;
  effort: boolean;
}
export const NOTHING_EXTRA: ShareOptions = { weights: false, route: false, effort: false };

/** Wie auf den Karten nach dem Training: nichts zu feiern, wenn jemand krank war oder bewusst leichter trainiert hat. */
export function shareMoment(lib: Library, workout: Workout): Moment | null {
  // Nur, was es davor schon gab: Sonst gälte ein Wiedereinstieg mit seinem letzten Training als vorbei.
  const then = { ...lib, workouts: lib.workouts.filter((w) => started(w) < started(workout)) };
  if (easeInHint(then, workout)) return null;
  // false: trotz Pause oder Deload mit voller Last. Im Deload war das eine bewusste Wahl, nach einer Pause bleibt es ruhig.
  const full = workout.exercises.some((e) => e.eased === false);
  if (full ? currentBreak(then, workout) : inDeload(lib, started(workout))) return null;
  return bestMoment(lib, workout);
}

/** Verrät dieser Moment ein Gewicht? */
export const hasWeight = (moment: Moment | null): boolean =>
  !!moment && (moment.kind === 'record' ? moment.record.kind === 'weight' : moment.metric === 'weight' || moment.weight != null);
