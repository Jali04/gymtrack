// Intervalle: Belastung und Pause im Wechsel. Alles wird aus der vergangenen
// Zeit berechnet, dadurch stimmt der Stand auch nach dem Sperren des Handys.
import type { IntervalSet } from './types';

export interface IntervalPlan {
  workSec: number;
  restSec: number;
  rounds: number;
}

export const PRESETS = {
  tabata: { workSec: 20, restSec: 10, rounds: 8 },
  emom: { workSec: 60, restSec: 0, rounds: 10 },
  custom: { workSec: 40, restSec: 20, rounds: 5 },
} satisfies Record<string, IntervalPlan>;
export type IntervalMode = keyof typeof PRESETS;

/** Zeit zum Hinstellen vor der ersten Runde. */
export const PREPARE_SEC = 10;
/** iOS merkt sich höchstens 64 geplante Mitteilungen, je Runde sind es zwei. */
export const LIMITS = { workSec: [5, 600], restSec: [0, 600], rounds: [1, 30] } as const;

export const clampPlan = (p: IntervalPlan): IntervalPlan => {
  const clamp = (key: keyof IntervalPlan) => Math.max(LIMITS[key][0], Math.min(LIMITS[key][1], Math.round(p[key]) || 0));
  return { workSec: clamp('workSec'), restSec: clamp('restSec'), rounds: clamp('rounds') };
};

/** Kurze Zeiten fein, lange in größeren Schritten. */
export function stepSec(sec: number, direction: -1 | 1): number {
  const from = direction > 0 ? sec : sec - 1;
  const step = from < 60 ? 5 : from < 180 ? 15 : 30;
  return direction > 0 ? (Math.floor(sec / step) + 1) * step : (Math.ceil(sec / step) - 1) * step;
}

/** Nach der letzten Runde kommt keine Pause mehr. */
export const workoutSec = ({ workSec, restSec, rounds }: IntervalPlan) => rounds * workSec + (rounds - 1) * restSec;

export interface Position {
  phase: 'prepare' | 'work' | 'rest' | 'done';
  /** Laufende Runde, ab 1 */
  round: number;
  leftSec: number;
  phaseSec: number;
}

/** Stand nach `elapsed` Sekunden, die Vorbereitung zählt mit. */
export function positionAt(plan: IntervalPlan, elapsed: number): Position {
  if (elapsed < PREPARE_SEC) return { phase: 'prepare', round: 1, leftSec: PREPARE_SEC - elapsed, phaseSec: PREPARE_SEC };
  const time = elapsed - PREPARE_SEC;
  if (time >= workoutSec(plan)) return { phase: 'done', round: plan.rounds, leftSec: 0, phaseSec: 0 };
  const cycle = plan.workSec + plan.restSec;
  const round = Math.floor(time / cycle) + 1;
  const inside = time % cycle;
  return inside < plan.workSec
    ? { phase: 'work', round, leftSec: plan.workSec - inside, phaseSec: plan.workSec }
    : { phase: 'rest', round, leftSec: cycle - inside, phaseSec: plan.restSec };
}

/** Runden, deren Belastung ganz geschafft ist. */
export function roundsDone(plan: IntervalPlan, elapsed: number): number {
  const { phase, round } = positionAt(plan, elapsed);
  return phase === 'done' ? plan.rounds : phase === 'rest' ? round : round - 1;
}

export interface Cue {
  /** Sekunden seit dem Start */
  at: number;
  phase: 'work' | 'rest' | 'done';
  round: number;
}

/** Alle Wechsel, die noch kommen. */
export function cuesAfter(plan: IntervalPlan, elapsed: number): Cue[] {
  const cues: Cue[] = [];
  for (let round = 1; round <= plan.rounds; round++) {
    const start = PREPARE_SEC + (round - 1) * (plan.workSec + plan.restSec);
    cues.push({ at: start, phase: 'work', round });
    if (round === plan.rounds) cues.push({ at: start + plan.workSec, phase: 'done', round });
    else if (plan.restSec) cues.push({ at: start + plan.workSec, phase: 'rest', round });
  }
  return cues.filter((c) => c.at > elapsed);
}

/** Eintrag im Training, gleiche Form wie in der Web-App. */
export const intervalSet = (mode: IntervalMode, plan: IntervalPlan, rounds: number): IntervalSet => ({
  mode, workSec: plan.workSec, restSec: plan.restSec, rounds, totalSec: workoutSec({ ...plan, rounds }),
});
