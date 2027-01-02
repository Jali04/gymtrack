// Krank, Urlaub, Deload und der leichtere Einstieg nach einer Pause.
//
// Einträge liegen wie in der Web-App in weekStatus.absences (js/absences.js). Ob
// jemand gerade aus einer Pause kommt, steht nirgends: Es ergibt sich aus dem Verlauf.
import { findExercise, workoutDomain } from './exercises';
import type { Absence, AbsenceMode, Library, WeekStatus, Workout } from './types';

export const DAY_MS = 86_400_000;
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
// Wird je Training und Tag gefragt, sortiert aber nur einmal: Der Status wird nie verändert, nur ersetzt.
const sorted = new WeakMap<WeekStatus, Absence[]>();
function readable(ws: WeekStatus): Absence[] {
  const known = sorted.get(ws);
  if (known) return known;
  const list = listOf(ws).filter((a) => a && isDay(a.from) && [...PAUSE_MODES, 'deload'].includes(a.mode))
    .sort((a, b) => (a.from < b.from ? 1 : -1));
  sorted.set(ws, list);
  return list;
}

/** Letzter Tag. Ein Deload ohne Ende hört nach einer Woche von selbst auf, sonst bliebe es für immer leicht. */
export const lastDay = (a: Pick<Absence, 'mode' | 'from' | 'to'>): string => a.to ?? (a.mode === 'deload' ? shiftDay(a.from, DELOAD_DAYS - 1) : OPEN);

/** Was an diesem Tag gilt. Der zuletzt begonnene Eintrag gewinnt. */
export const absenceOn = (lib: Library, day: string): Absence | null => onDay(lib.profile.weekStatus, day);
function onDay(ws: WeekStatus, day: string): Absence | null {
  if (listOf(ws).length) return readable(ws).find((a) => a.from <= day && day <= lastDay(a)) ?? null;
  // Sehr alte Web-Versionen kannten nur den Modus dieser Woche.
  const { mode } = ws;
  const week = Number(ws.weekKey);
  return mode && day === dayKey(Date.now()) && Date.now() >= week && Date.now() < week + 7 * DAY_MS && [...PAUSE_MODES, 'deload'].includes(mode) ? { id: '', mode: mode as AbsenceMode, from: day, to: null } : null;
}
export const isSick = (lib: Library, time: number) => absenceOn(lib, dayKey(time))?.mode === 'sick';
export const inDeload = (lib: Library, time: number) => absenceOn(lib, dayKey(time))?.mode === 'deload';

type Entry = Pick<Absence, 'mode' | 'from' | 'to'> & { id?: string };

const isAbsence = (a: unknown): a is Absence => !!a && isDay((a as Absence).from);
const endOf = (a: Entry) => lastDay(a);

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
  const others = listOf(ws).filter((a) => a !== old).flatMap((a) => (isAbsence(a) ? cutOut(a, next, newId, dayKey(now)) : [a]));
  return withMode(ws, inOrder([...others, next]), now);
}

const inOrder = (list: Absence[]) => {
  const order = (a: Absence) => (isAbsence(a) ? a.from : '');
  return [...list].sort((a, b) => (order(a) < order(b) ? -1 : 1)).slice(-MAX);
};

const isOpen = (a: Entry) => endOf(a) === OPEN;

/**
 * Was von `a` neben `by` übrig bleibt. Läuft einer von beiden noch, gilt an gemeinsamen Tagen der
 * später begonnene: Ein geplanter Urlaub bleibt neben „krank“ stehen, Vergangenes auch.
 */
function cutOut(a: Absence, by: Entry, newId: () => string, today: string): Absence[] {
  if (endOf(a) < by.from || a.from > endOf(by)) return [a];
  if (isOpen(by) && a.from > by.from && (a.from > today || endOf(a) < today)) return [a];
  if (isOpen(a) && a.from < by.from && by.from > today) return [a];
  const before = a.from < by.from ? [{ ...a, to: shiftDay(by.from, -1) }] : [];
  const after = endOf(a) > endOf(by) ? [{ ...a, id: before.length ? newId() : a.id, from: shiftDay(endOf(by), 1) }] : [];
  return [...before, ...after];
}

export const dropAbsence = (ws: WeekStatus, id: string, now = Date.now()) => withMode(ws, id ? listOf(ws).filter((a) => a?.id !== id) : listOf(ws), now);

/**
 * Wieder da: Gestern war der letzte Tag. Erst heute eingetragen heißt, es war keiner.
 * Haben zwei Geräte dasselbe eingetragen, enden beide.
 */
export function endAbsence(ws: WeekStatus, now = Date.now()): WeekStatus {
  const today = dayKey(now);
  const mode = onDay(ws, today)?.mode;
  return withMode(ws, listOf(ws).flatMap((a) =>
    !isAbsence(a) || a.mode !== mode || a.from > today || today > lastDay(a) ? [a]
      : a.from === today ? [] : [{ ...a, to: shiftDay(today, -1) }]), now);
}

/** Einträge ohne Konto kommen an den Tagen dazu, an denen im Konto noch nichts steht. */
export function adoptAbsences(ws: WeekStatus, added: Absence[], newId: () => string, now = Date.now()): WeekStatus {
  const taken = listOf(ws).filter(isAbsence);
  const free = added.flatMap((x) => taken.reduce((left, a) => left.flatMap((y) => cutOut(y, a, newId, dayKey(now))), [x]));
  return free.length ? withMode(ws, inOrder([...listOf(ws), ...free]), now) : ws;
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

/** Ab so vielen Tagen zählt ein Eintrag. Ein Tag im Bett oder ein Wochenende weg ist keine Pause. */
const SICK_FROM_DAYS = 3;
const AWAY_FROM_DAYS = 7;

/** Schritte nach der Lücke zwischen zwei Trainings */
function planBetween(lib: Library, from: number, to: number): { days: number; steps: Ease[] } {
  const [first, last] = [dayKey(from), dayKey(to)];
  const days = daysBetween(first, last);
  const away = (modes: string[]) => absencesOf(lib).filter((a) => modes.includes(a.mode)).reduce((sum, a) => {
    const begin = a.from > first ? a.from : first;
    const end = lastDay(a) < last ? lastDay(a) : last;
    return sum + Math.max(0, daysBetween(begin, end) + 1);
  }, 0);
  const sick = away(['sick']);
  if (sick >= SICK_FROM_DAYS) return { days, steps: sick < 7 && days < 14 ? easePlan(6, 'sick') : easePlan(days, 'sick') };
  return { days, steps: easePlan(days, away(['vacation', 'travel']) >= AWAY_FROM_DAYS ? 'away' : null) };
}

const gymTimes = (lib: Library, before: number, except?: string) =>
  lib.workouts.filter((w) => w.id !== except && isGym(lib, w) && started(w) < before).map(started).sort((a, b) => b - a);

export interface Break {
  /** Beginn des ersten Trainings danach */
  back: number;
  days: number;
  steps: Ease[];
}

/** Wer immer nur alle zwei Wochen trainiert, macht keine Pause. */
function isUsualGap(lib: Library, gaps: number[], from: number, to: number, days: number): boolean {
  if (days >= 21 || gaps.length < 3) return false;
  const sorted = [...gaps].sort((a, b) => a - b);
  const usual = sorted[Math.floor((sorted.length - 1) / 2)];
  const logged = absencesOf(lib).some((a) => PAUSE_MODES.includes(a.mode) && a.from <= dayKey(to) && lastDay(a) >= dayKey(from));
  return !logged && days <= usual * 1.25;
}

/** Die Pause vor dem Training `i`, aufsteigende Zeiten. Was für jemanden üblich ist, zählt nicht. */
function pauseBefore(lib: Library, times: number[], i: number): { days: number; steps: Ease[] } {
  const { days, steps } = planBetween(lib, times[i - 1], times[i]);
  const last = times.slice(Math.max(0, i - 7), i).map(dayKey);
  const gaps = last.slice(1).map((day, k) => daysBetween(last[k], day));
  return { days, steps: isUsualGap(lib, gaps, times[i - 1], times[i], days) ? [] : steps };
}

/** Zwei Pläne auf einmal: Es gilt jeweils das Leichtere. */
export function lighter(a: Ease, b: Ease | undefined): Ease {
  if (!b) return a;
  const weight = a.weight == null || b.weight == null ? undefined : Math.min(a.weight, b.weight);
  return { ...(weight == null ? {} : { weight }), sets: Math.min(a.sets, b.sets) };
}

const WEEK_MS = 7 * DAY_MS;
const LOOK_BACK_MS = 180 * DAY_MS;

/**
 * Die Pause, aus der jemand gerade zurückkommt. Je Schritt gilt sie höchstens eine Woche.
 * Kommt mitten im Wiedereinstieg eine zweite Pause, gilt der Rest des alten Plans weiter,
 * sonst ginge es nach einem Rückfall schneller hoch als ohne. `trained`: Zeiten, zu denen die Übung dran war.
 */
export function currentBreak(lib: Library, current: Workout, trained?: number[]): Break | null {
  const now = started(current);
  const times = [...gymTimes(lib, now, current.id).reverse(), now];
  const done = trained ?? times.slice(0, -1);
  let open = null as Break | null;
  for (let i = 1; i < times.length; i++) {
    const [from, to] = [times[i - 1], times[i]];
    if (now - to > LOOK_BACK_MS) continue;
    const { days, steps } = pauseBefore(lib, times, i);
    if (!steps.length) continue;
    const { back, steps: before }: Break = open ?? { back: 0, days: 0, steps: [] };
    const rest: Ease[] = from - back <= before.length * WEEK_MS ? before.slice(done.filter((time) => time >= back && time < to).length) : [];
    const [long, short] = steps.length >= rest.length ? [steps, rest] : [rest, steps];
    open = { back: to, days, steps: long.map((step, k) => lighter(step, short[k])) };
  }
  return open && now - open.back <= open.steps.length * WEEK_MS ? open : null;
}

/** Gab es nach diesen Werten eine Trainingspause? Mobility allein zählt nicht als Training. */
export function pausedSince(lib: Library, date: number, now: number): boolean {
  const times = [...new Set([date, ...gymTimes(lib, now)])].sort((a, b) => a - b).concat(now);
  return times.some((time, i) => i > 0 && time > date && pauseBefore(lib, times, i).steps.length > 0);
}

/* ---- Wiedereinstieg mit Claude ---- */

const COMEBACK_EXPIRE_DAYS = 21;

/** Auch mit getauschten Übungen: Dann trägt das Training noch den Namen der Einheit. */
const isUnit = (w: Workout, unit: ComebackUnit) =>
  (!!unit.name && w.templateName === unit.name) || w.exercises.some((e) => e.exId && unit.exerciseIds.includes(e.exId));

/** Trainings, die als Einheit zählen: Krafttrainings, bei einer reinen Mobility-Einheit auch eines mit deren Übungen. */
function unitsDone(lib: Library, units: ComebackUnit[], begin: number): number[] {
  const mobility = units.map((u) => u.exerciseIds.length > 0 && workoutDomain(lib, { id: '', date: 0, startTime: 0, exercises: u.exerciseIds.map((exId) => ({ exId, sets: [] })) }) === 'mobility');
  const done: number[] = [];
  for (const w of lib.workouts.filter((x) => started(x) >= begin).sort((a, b) => started(a) - started(b))) {
    if (isGym(lib, w) || (mobility[done.length] && isUnit(w, units[done.length]))) done.push(started(w));
  }
  return done;
}

/** Erledigte Einheiten seit Beginn, auf Wunsch nur die vor einem Training. null, wenn kein Wiedereinstieg läuft. Den Status beenden die Web-App und endComeback: Abgeschlossene und abgelaufene zählen hier trotzdem nicht mehr. Für Trainings von vor dem Beenden gilt der Plan weiter, auch wenn man sie später korrigiert. */
function comebackDone(lib: Library, now: number, before = Infinity): { at: number; begin: number; last: number } | null {
  const { comeback } = lib.profile.weekStatus;
  if (!comeback || (comeback.status !== 'active' && !(now < Number(comeback.endedAt)))) return null;
  const begin = Number(comeback.startedAt) || 0;
  if (now < begin) return null;
  const since = unitsDone(lib, unitsOf(lib), begin).filter((time) => time < before);
  if (comeback.sessions && since.length >= comeback.sessions) return null;
  const runs = comeback.expiresAt ? now <= Number(comeback.expiresAt) : now - Math.max(begin, ...since) <= COMEBACK_EXPIRE_DAYS * DAY_MS;
  return runs ? { at: since.length, begin, last: since.at(-1) ?? 0 } : null;
}

/**
 * Beendet den Wiedereinstieg, der gerade angezeigt wird, wie dismissComeback in js/comeback.js. Der Plan bleibt
 * gespeichert, gilt aber nicht mehr. Hat Claude inzwischen einen neuen angelegt, passiert nichts.
 */
export function endComeback(ws: WeekStatus, startedAt: number, now = Date.now()): WeekStatus {
  const { comeback } = ws;
  if (comeback?.status !== 'active' || (Number(comeback.startedAt) || 0) !== startedAt) return ws;
  const mode = onDay(ws, dayKey(now))?.mode;
  // Mehr als den Plan selbst fasst die App nicht an, auch nicht den Merker comebackPrompted der Web-App.
  return { ...ws, comeback: { ...comeback, status: 'done', endedAt: now, duringPause: !!mode && mode !== 'deload' } };
}

export const inComeback = (lib: Library, now: number): boolean => comebackDone(lib, now) != null;

export interface ComebackUnit {
  name: string;
  exerciseIds: string[];
}
export interface ComebackPlan {
  units: ComebackUnit[];
  /** Daran erkennt man den Plan wieder */
  startedAt: number;
  /** Welche Einheit jetzt dran ist */
  at: number;
  /** Letzter Tag in ms */
  until: number | null;
  /** Seit dem Plan wieder krank gewesen: Die Werte sind dann wohl zu hoch. */
  sickSince: boolean;
  /** Heute schon eine Einheit gemacht */
  doneToday: boolean;
}

/** Übungen, die es nicht mehr gibt, fallen weg. */
function unitsOf(lib: Library): ComebackUnit[] {
  const units: unknown = lib.profile.weekStatus.comeback?.units;
  return (Array.isArray(units) ? units : []).map((x): ComebackUnit => {
    const { name, exercises } = (x ?? {}) as { name?: unknown; exercises?: unknown };
    return {
      name: typeof name === 'string' ? name.trim().slice(0, 100) : '',
      exerciseIds: (Array.isArray(exercises) ? exercises : []).filter((id): id is string => typeof id === 'string' && !!findExercise(lib, id)),
    };
  });
}

/** Der Plan von Claude für den Wiedereinstieg */
export function comebackPlan(lib: Library, now: number): ComebackPlan | null {
  const run = lib.profile.weekStatus.comeback?.status === 'active' ? comebackDone(lib, now) : null;
  const units = unitsOf(lib);
  if (!run || !units[run.at]?.exerciseIds.length) return null;
  return {
    units, startedAt: run.begin, at: run.at, until: Number(lib.profile.weekStatus.comeback?.expiresAt) || null,
    sickSince: absencesOf(lib).some((a) => a.mode === 'sick' && a.from > dayKey(run.begin) && a.from <= dayKey(now)),
    doneToday: dayKey(run.last) === dayKey(now),
  };
}

/** Was Claude für diese Übung in dem Training vorgesehen hat, das zu dieser Zeit begann */
export function plannedByClaude(lib: Library, exId: string | undefined, now: number): { sets: number; weight?: number; reps?: number; secs?: number; note?: string } | null {
  const at = comebackDone(lib, now, now)?.at;
  const plan = lib.profile.weekStatus.comeback?.plan as Record<string, { sessions?: unknown[]; note?: unknown } | undefined> | null | undefined;
  if (at == null || !exId || !plan || typeof plan !== 'object' || !Object.hasOwn(plan, exId)) return null;
  const sessions = plan[exId]?.sessions;
  const x = (Array.isArray(sessions) ? sessions[at] : null) as Record<string, unknown> | null | undefined;
  if (!x || typeof x !== 'object') return null;
  const num = (v: unknown, max: number) => (typeof v === 'number' && v >= 0 && v <= max ? v : undefined);
  const [weight, reps, secs] = [num(x.weight, 1000), num(x.reps, 100), num(x.secs, 3600)];
  const note = x.note ?? plan[exId]?.note;
  // Gewicht 0 heißt ohne Zusatzgewicht. Fehlt es, soll man selbst wählen.
  return {
    sets: Math.min(10, Math.max(1, Math.round(Number(x.sets)) || 1)),
    ...(weight != null && { weight }), ...(reps && { reps }), ...(secs && { secs }), ...(typeof note === 'string' && note.trim() && { note: note.trim().slice(0, 200) }),
  };
}
