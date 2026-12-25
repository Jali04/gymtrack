// Pausentimer. Gespeichert wird nur der Endzeitpunkt; so stimmt die Restzeit
// auch, wenn das Handy gesperrt war oder die App neu gestartet wurde.

import type { ExType, SetKind } from './types';

export interface RestTimer {
  endAt: number;
  totalSec: number;
}

/** Vorgabe der Web-App. Steht sie noch da, hat niemand eine eigene Zeit gewählt. */
export const WEB_DEFAULT_REST_SEC = 90;

const COMPOUND_SEC = 150;
const SMALL_SEC = 90;
const WARMUP_SEC = 60;

// Von oben nach unten, der erste Treffer zählt: "Trizeps Dips" ist eine große
// Übung, "Trizepsdrücken" und "Schrägbank Curls" sind kleine.
const BY_NAME: [RegExp, number][] = [
  [/wade|calf|calves|adduk|abduk|adduct|abduct/, SMALL_SEC],
  [/kniebeuge|squat|kreuzheben|deadlift|\brdls?\b|hackenschmidt|rack ?pull|bankdrück|bench press|dips?\b/, COMPOUND_SEC],
  [/curl|beinbeuger|stirndrück|french press|pallof|sit ?up|bauch|\bflies\b|straight arm|gestreckten? arm|trizeps|triceps|push ?down|butterfly|fliegende|\bfl(y|ys|yes)\b|heben (vorne|seitlich)|seitheben|frontheben|raise|face pull|pullover|beinstrecker|extension|kickback|shrug|crunch/, SMALL_SEC],
  [/drücken|press|rudern|\brow|klimmz|pull ?up|chin ?up|latzug|lat zug|latzieh|\bohp\b|glute bridge|beckenheben|hip ?thrust|umsetzen|thruster|pull ?down|bank|bench|ausfallschritt|lunge|good morning|liegestütz|push ?up|step ?up|clean|snatch/, COMPOUND_SEC],
];

/** Passende Pause, wenn keine eigene Zeit eingestellt ist. */
export function autoRestSec(name: string, type: ExType, kind: SetKind = 'N'): number {
  if (type !== 'strength') return SMALL_SEC;
  if (kind === 'W') return WARMUP_SEC;
  const text = name.toLowerCase().normalize('NFC').replace(/-/g, ' ');
  return BY_NAME.find(([pattern]) => pattern.test(text))?.[1] ?? SMALL_SEC;
}

export const REST_MIN = 15;
export const REST_MAX = 600;
export const clampRest = (sec: number) => Math.max(REST_MIN, Math.min(REST_MAX, Math.round(sec)));

/** Eingetippte Zeit in Sekunden, null außerhalb der Grenzen. 2:75 ist erlaubt und heißt 3:15. */
export function typedRest(min: string, sec: string): number | null {
  const total = Number(min) * 60 + Number(sec);
  return total >= REST_MIN && total <= REST_MAX ? total : null;
}

export const startRest = (sec: number, now = Date.now()): RestTimer => ({ endAt: now + sec * 1000, totalSec: sec });

export const remainingSec = (t: RestTimer, now = Date.now()) => Math.max(0, Math.ceil((t.endAt - now) / 1000));

/** ±15 s während der laufenden Pause; beim Verkürzen bleiben 5 s, sofern noch so viel übrig war. */
export function shiftRest(t: RestTimer, delta: number, now = Date.now()): RestTimer {
  const before = remainingSec(t, now);
  const left = Math.max(Math.min(5, before), Math.min(600, before + delta));
  return { endAt: now + left * 1000, totalSec: Math.max(left, t.totalSec + delta) };
}
