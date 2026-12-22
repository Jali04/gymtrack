// Pausentimer. Gespeichert wird nur der Endzeitpunkt; so stimmt die Restzeit
// auch, wenn das Handy gesperrt war oder die App neu gestartet wurde.

export interface RestTimer {
  endAt: number;
  totalSec: number;
}

export const DEFAULT_REST_SEC = 90;

export const clampRest = (sec: number) => Math.max(15, Math.min(600, Math.round(sec)));

export const startRest = (sec: number, now = Date.now()): RestTimer => ({ endAt: now + sec * 1000, totalSec: sec });

export const remainingSec = (t: RestTimer, now = Date.now()) => Math.max(0, Math.ceil((t.endAt - now) / 1000));

/** ±15 s während der laufenden Pause; es bleiben immer mindestens 5 s. */
export function shiftRest(t: RestTimer, delta: number, now = Date.now()): RestTimer {
  const left = Math.max(5, Math.min(600, remainingSec(t, now) + delta));
  return { endAt: now + left * 1000, totalSec: Math.max(left, t.totalSec + delta) };
}
