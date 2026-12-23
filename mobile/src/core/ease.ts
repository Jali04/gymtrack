// Krank, Urlaub, Deload und der leichtere Einstieg nach einer Pause.
//
// Einträge liegen wie in der Web-App in weekStatus.absences (js/absences.js). Ob
// jemand gerade aus einer Pause kommt, steht nirgends: Es ergibt sich aus dem Verlauf.
import { workoutDomain } from './exercises';
import type { Absence, AbsenceMode, Library, WeekStatus, Workout } from './types';

const DAY_MS = 86_400_000;
export const started = (w: Workout) => w.startTime || w.date || 0;
export const isGym = (lib: Library, w: Workout) => workoutDomain(lib, w) !== 'mobility';

/* ---- Tage ---- */

export function dayKey(time: number): string {
  const d = new Date(time);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}
/** Mittags, damit die Zeitumstellung keinen Tag verschiebt. */
export function dayTime(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}
export const shiftDay = (key: string, days: number) => dayKey(dayTime(key) + days * DAY_MS);
/** Kalendertage von `a` bis `b` */
export const daysBetween = (a: string, b: string) => Math.round((dayTime(b) - dayTime(a)) / DAY_MS);

/* ---- Einträge ---- */

export const MODES: AbsenceMode[] = ['sick', 'vacation', 'deload'];
/** „Unterwegs“ gibt es nur noch in älteren Einträgen, es zählt wie Urlaub. */
const PAUSE_MODES = ['sick', 'vacation', 'travel'];
const DELOAD_DAYS = 7;
const MAX = 300; // wie in der Web-App
const OPEN = '9999-12-31';

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const listOf = (ws: WeekStatus): Absence[] => (Array.isArray(ws.absences) ? ws.absences : []);
/** Neueste zuerst. Einträge, die keine Version lesen kann, bleiben gespeichert und fehlen hier. */
export const absencesOf = (lib: Library): Absence[] => readable(lib.profile.weekStatus);
const readable = (ws: WeekStatus) =>
  listOf(ws).filter((a) => a && isDay(a.from) && [...PAUSE_MODES, 'deload'].includes(a.mode))
    .sort((a, b) => (a.from < b.from ? 1 : -1));

/** Letzter Tag. Ein Deload ohne Ende hört nach einer Woche von selbst auf, sonst bliebe es für immer leicht. */
export const lastDay = (a: Absence): string => a.to ?? (a.mode === 'deload' ? shiftDay(a.from, DELOAD_DAYS - 1) : OPEN);

/** Was an diesem Tag gilt. Der zuletzt begonnene Eintrag gewinnt. */
export const absenceOn = (lib: Library, day: string): Absence | null => onDay(lib.profile.weekStatus, day);
function onDay(ws: WeekStatus, day: string): Absence | null {
  if (listOf(ws).length) return readable(ws).find((a) => a.from <= day && day <= lastDay(a)) ?? null;
  // Sehr alte Web-Versionen kannten nur den Modus dieser Woche.
  const { mode } = ws;
  return mode && day === dayKey(Date.now()) && [...PAUSE_MODES, 'deload'].includes(mode) ? { id: '', mode: mode as AbsenceMode, from: day, to: null } : null;
}
export const isSick = (lib: Library, time: number) => absenceOn(lib, dayKey(time))?.mode === 'sick';
export const inDeload = (lib: Library, time: number) => absenceOn(lib, dayKey(time))?.mode === 'deload';

type Entry = Pick<Absence, 'mode' | 'from' | 'to'> & { id?: string };

const isAbsence = (a: unknown): a is Absence => !!a && isDay((a as Absence).from);
const endOf = (a: Absence) => a.to ?? OPEN;

/** Für die Web-App und den Claude-Connector steht der heutige Modus noch einmal extra da. */
function withMode(ws: WeekStatus, absences: Absence[], now: number): WeekStatus {
  const next = { weekKey: 0, ...ws, absences, mode: 'normal' };
  return { ...next, mode: onDay(next, dayKey(now))?.mode ?? 'normal' };
}

/** Trägt einen Zeitraum ein oder ändert ihn. Was sich überschneidet, weicht aus (wie addAbsence in js/absences.js). */
export function putAbsence(ws: WeekStatus, entry: Entry, newId: () => string, now = Date.now()): WeekStatus {
  const id = entry.id || newId();
  const old = listOf(ws).find((a) => a?.id === id);
  const next: Absence = { ...old, id, mode: entry.mode, from: entry.from, to: entry.to };
  const others = listOf(ws).filter((a) => a !== old).flatMap((a) => {
    if (!isAbsence(a) || endOf(a) < next.from || a.from > endOf(next)) return [a];
    const before = a.from < next.from ? [{ ...a, to: shiftDay(next.from, -1) }] : [];
    const after = endOf(a) > endOf(next) ? [{ ...a, id: before.length ? newId() : a.id, from: shiftDay(endOf(next), 1) }] : [];
    return [...before, ...after];
  });
  const order = (a: Absence) => (isAbsence(a) ? a.from : '');
  return withMode(ws, [...others, next].sort((a, b) => (order(a) < order(b) ? -1 : 1)).slice(-MAX), now);
}

export const dropAbsence = (ws: WeekStatus, id: string, now = Date.now()) => withMode(ws, listOf(ws).filter((a) => a?.id !== id), now);

/** Wieder da: Gestern war der letzte Tag. Erst heute eingetragen heißt, es war keiner. */
export function endAbsence(ws: WeekStatus, id: string, now = Date.now()): WeekStatus {
  const today = dayKey(now);
  return withMode(ws, listOf(ws).flatMap((a) => (a?.id !== id ? [a] : a.from >= today ? [] : [{ ...a, to: shiftDay(today, -1) }])), now);
}

/** Einträge ohne Konto kommen dazu, wo im Konto noch nichts steht. */
export function adoptAbsences(ws: WeekStatus, added: Absence[], now = Date.now()): WeekStatus {
  const free = added.filter((x) => !listOf(ws).some((a) => isAbsence(a) && a.from <= endOf(x) && endOf(a) >= x.from));
  return free.length ? withMode(ws, [...listOf(ws), ...free], now) : ws;
}

/* ---- Leichter starten ---- */

/** Anteil am Gewicht und an den Arbeitssätzen. Ohne `weight` ist es zu lange her, um Kilos vorzuschlagen. */
export interface Ease {
  weight?: number;
  sets: number;
}
export const DELOAD: Ease = { weight: 0.9, sets: 0.5 };

const plan = (weights: number[], sets: number[]): Ease[] => weights.map((weight, i) => ({ weight, sets: sets[i] }));

/** Ein Schritt je Training. Mehr Tage Pause heißt mehr Schritte. */
export function easePlan(gapDays: number, reason: 'sick' | 'away' | null): Ease[] {
  const sick = reason === 'sick';
  if (gapDays < 7) return sick ? plan([0.85], [0.7]) : [];
  if (gapDays < 21) {
    if (sick) return plan([0.7, 0.85], [0.6, 0.8]);
    if (gapDays >= 14) return plan([0.75, 0.9], [0.6, 0.8]);
    return reason ? plan([0.9], [0.8]) : [];
  }
  if (gapDays < 42) return plan(sick ? [0.6, 0.75, 0.85] : [0.65, 0.8, 0.9], [0.5, 0.7, 0.85]);
  const long = plan(sick ? [0.5, 0.65, 0.75, 0.85] : [0.55, 0.7, 0.8, 0.9], [0.5, 0.6, 0.75, 0.85]);
  return gapDays < 180 ? long : long.map(({ sets }) => ({ sets }));
}

/** Ab so vielen Tagen zählt ein Eintrag. Ein einzelner Tag im Bett ist keine Pause. */
const COUNTS_FROM_DAYS = 3;

/** Schritte nach der Lücke zwischen zwei Trainings */
function planBetween(lib: Library, from: number, to: number): { days: number; steps: Ease[] } {
  const [first, last] = [dayKey(from), dayKey(to)];
  const days = daysBetween(first, last);
  const away = (modes: string[]) => absencesOf(lib).filter((a) => modes.includes(a.mode)).reduce((sum, a) => {
    const begin = a.from > first ? a.from : first;
    const end = lastDay(a) < last ? lastDay(a) : last;
    return sum + Math.max(0, daysBetween(begin, end) + 1);
  }, 0);
  const reason = away(['sick']) >= COUNTS_FROM_DAYS ? 'sick' : away(['vacation', 'travel']) >= COUNTS_FROM_DAYS ? 'away' : null;
  return { days, steps: easePlan(days, reason) };
}

const gymTimes = (lib: Library, before: number, except?: string) =>
  lib.workouts.filter((w) => w.id !== except && isGym(lib, w) && started(w) < before).map(started).sort((a, b) => b - a);

export interface Break {
  /** Beginn des ersten Trainings danach */
  back: number;
  days: number;
  steps: Ease[];
}

/** Die Pause, aus der jemand gerade zurückkommt. Je Schritt gilt sie höchstens eine Woche. */
export function currentBreak(lib: Library, current: Workout): Break | null {
  const now = started(current);
  const times = [now, ...gymTimes(lib, now, current.id)];
  for (let i = 0; i + 1 < times.length && now - times[i] <= 28 * DAY_MS; i++) {
    const { days, steps } = planBetween(lib, times[i + 1], times[i]);
    if (steps.length) return now - times[i] <= steps.length * 7 * DAY_MS ? { back: times[i], days, steps } : null;
  }
  return null;
}

/** Gab es nach diesen Werten eine Trainingspause? Mobility allein zählt nicht als Training. */
export function pausedSince(lib: Library, date: number, now: number): boolean {
  const times = [now, ...gymTimes(lib, now).filter((time) => time > date), date];
  return times.some((time, i) => i > 0 && planBetween(lib, time, times[i - 1]).steps.length > 0);
}

/* ---- Wiedereinstieg mit Claude ---- */

const COMEBACK_EXPIRE_DAYS = 21;

/** Den Status beendet nur die Web-App. Abgeschlossene und abgelaufene Wiedereinstiege zählen hier trotzdem nicht mehr. */
export function inComeback(lib: Library, now: number): boolean {
  const { comeback } = lib.profile.weekStatus;
  if (comeback?.status !== 'active') return false;
  const begin = Number(comeback.startedAt) || 0;
  const since = lib.workouts.filter((w) => isGym(lib, w) && started(w) >= begin).map(started);
  if (comeback.sessions && since.length >= comeback.sessions) return false;
  if (comeback.expiresAt) return now <= Number(comeback.expiresAt);
  return now - Math.max(begin, ...since) <= COMEBACK_EXPIRE_DAYS * DAY_MS;
}
