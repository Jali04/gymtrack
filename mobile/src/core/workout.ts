// Regeln rund ums Training. Gleiche Bedeutung wie js/workout.js, damit ein
// Training aus dieser App in der Web-App genauso aussieht wie ein dort geloggtes.

import { emptyLibrary, entryDomain, entryName, entryType, findExercise, isAssisted, isBodyweight, templateExercises, workoutDomain } from './exercises';
import { paceText, parseDuration, runTimeText } from './format';
import { entryTarget } from './targets';
import type { ExType, Library, Program, Template, Workout, WorkoutEntry, WorkoutSet } from './types';

export const uid = (): string =>
  Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---- Starten ---- */

export function newWorkout(now = Date.now()): Workout {
  return { id: uid(), date: now, startTime: now, exercises: [] };
}

export function workoutFromTemplate(lib: Library, tmpl: Template, now = Date.now()): Workout {
  return {
    ...newWorkout(now),
    templateId: tmpl.id,
    // Der Name wird mitgespeichert, damit der Verlauf lesbar bleibt, wenn die
    // Vorlage später umbenannt oder gelöscht wird.
    templateName: tmpl.name,
    exercises: templateExercises(lib, tmpl).map(({ id: exId }) => ({ exId, sets: [] })),
  };
}

/** Gleiche Übungen wie im letzten Training, ohne dessen Sätze. */
export function repeatWorkout(lib: Library, last: Workout, now = Date.now()): Workout {
  return {
    ...newWorkout(now),
    templateId: last.templateId ?? null,
    templateName: last.templateName ?? null,
    exercises: last.exercises.map((e) => {
      const entry: WorkoutEntry = { exId: e.exId, sets: [] };
      if (e.isCustom) {
        entry.isCustom = true;
        entry.customName = e.customName;
        entry.exType = entryType(lib, e);
        if (e.customCategory != null) entry.customCategory = e.customCategory;
      }
      if (e.supersetGroup) entry.supersetGroup = e.supersetGroup;
      if (e.restSec) entry.restSec = e.restSec;
      return entry;
    }),
  };
}

export type Today =
  | { kind: 'none' }
  | { kind: 'rest'; program: Program }
  | { kind: 'template'; program: Program; template: Template };

export function todaysPlan(lib: Library, now = new Date()): Today {
  const program = lib.programs.find((p) => p.id === lib.profile.activeProgramId);
  if (!program) return { kind: 'none' };
  const templateId = program.schedule[String(now.getDay())];
  if (!templateId) return { kind: 'rest', program };
  const template = lib.templates.find((x) => x.id === String(templateId));
  if (!template) return { kind: 'none' }; // Vorlage gelöscht
  if (template.type === 'rest' || template.type === 'couch') return { kind: 'rest', program };
  return { kind: 'template', program, template };
}

/* ---- Sätze ---- */

export function blankSet(type: ExType, prev?: WorkoutSet): WorkoutSet {
  const kind = prev?.type ?? 'N';
  switch (type) {
    case 'cardio':
      return { type: kind, km: null, time: '', pace: '', rpe: null, done: false };
    case 'stretch':
      return { minutes: null, done: false };
    case 'isometric':
      return { type: kind, weight: null, secs: null, rpe: null, done: false };
    case 'time':
      return { secs: null, done: false };
    default:
      return { type: kind, weight: null, reps: null, rpe: null, done: false };
  }
}

export function setHasData(s: WorkoutSet): boolean {
  if ('secs' in s) return Number(s.secs) > 0;
  if (s.minutes != null) return Number(s.minutes) > 0;
  if ('km' in s || 'pace' in s || (s.time != null && !('reps' in s))) {
    return Number(s.km) > 0 || !!String(s.time ?? '').trim();
  }
  return Number(s.reps) > 0;
}

const VALUE_FIELDS: Record<ExType, (keyof WorkoutSet & string)[]> = {
  strength: ['weight', 'reps'],
  cardio: ['km', 'time'],
  stretch: ['minutes'],
  isometric: ['weight', 'secs'],
  time: ['secs'],
};

export const isEmpty = (v: unknown) => v == null || v === '';

/**
 * Füllt leere Felder mit den Werten vom letzten Mal, die als graue Zahlen im
 * Satz stehen. Eigene Eingaben bleiben unverändert.
 */
export function fillFromGhost(set: WorkoutSet, ghost: WorkoutSet | undefined, type: ExType): WorkoutSet {
  if (!ghost) return set;
  // Strecke und Zeit gehören zusammen: alte Zeit zu neuer Strecke ergäbe ein falsches Tempo.
  if (type === 'cardio' && (!isEmpty(set.km) || !isEmpty(set.time))) return set;
  const next = { ...set };
  for (const f of VALUE_FIELDS[type]) if (isEmpty(next[f]) && !isEmpty(ghost[f])) next[f] = ghost[f];
  if (type === 'cardio') next.pace = paceText(next.km, next.time);
  return next;
}

/** Hakt einen Satz ab und hält die tatsächliche Pause zum vorigen Satz fest. */
export function markDone(sets: WorkoutSet[], index: number, now = Date.now()): WorkoutSet[] {
  const next: WorkoutSet = { ...sets[index], done: true, doneAt: now };
  const prevDone = sets[index - 1]?.doneAt;
  if (prevDone) next.restActualSec = Math.round((now - prevDone) / 1000);
  return sets.map((s, i) => (i === index ? next : s));
}

/** Die Angabe gehört zu genau diesem Satz mit diesen Werten. */
export const withoutEffort = (s: WorkoutSet): WorkoutSet => (s.rpe == null ? s : { ...s, rpe: null });

export function markUndone(sets: WorkoutSet[], index: number): WorkoutSet[] {
  const { doneAt: _doneAt, restActualSec: _rest, pr: _pr, ...rest } = sets[index];
  return sets.map((s, i) => (i === index ? withoutEffort({ ...rest, done: false }) : s));
}

const FORGOTTEN_HOLD_SEC = 3600;

/** Gestoppte Sekunden, null bei Fehltipp oder vergessener Zeit. */
export function heldSec(set: WorkoutSet, now = Date.now()): number | null {
  const secs = set.holdAt ? Math.round((now - set.holdAt) / 1000) : 0;
  return secs < 1 || secs > FORGOTTEN_HOLD_SEC ? null : secs;
}

/** Trägt die gestoppte Zeit ein. Wer das Stoppen vergessen hat, bekommt keine Fantasiezeit. */
export function stopHold(set: WorkoutSet, type: ExType, now = Date.now()): WorkoutSet {
  const { holdAt, ...rest } = set;
  if (!holdAt) return set;
  const secs = heldSec(set, now);
  if (secs == null) return rest;
  return { ...rest, ...(type === 'stretch' ? { minutes: Math.round((secs / 60) * 100) / 100 } : { secs }) };
}

/** Im Supersatz pausiert man erst nach der letzten Übung, an der noch etwas offen ist. */
export function nextInSuperset(entries: WorkoutEntry[], index: number): WorkoutEntry | undefined {
  const group = entries[index]?.supersetGroup;
  if (!group) return undefined;
  const open = (e: WorkoutEntry) => !e.sets.length || e.sets.some((s) => !s.done);
  return entries.find((e, i) => i > index && e.supersetGroup === group && open(e));
}

/** Ein Supersatz mit nur noch einer Übung ist keiner mehr. */
export function dropLoneSupersets(entries: WorkoutEntry[]): WorkoutEntry[] {
  return entries.map((e) => {
    if (!e.supersetGroup || entries.filter((x) => x.supersetGroup === e.supersetGroup).length > 1) return e;
    const { supersetGroup: _group, ...rest } = e;
    return rest;
  });
}

/* ---- Letztes Mal ---- */

export interface LastTime {
  sets: WorkoutSet[];
  note?: string;
  date: number;
  /** Name des Trainingstags, wenn die Werte von einem anderen Tag stammen ('' = freies Training). */
  otherDay: string | null;
  restSec?: number;
}

const started = (w: Workout) => w.startTime || w.date || 0;

export function isSameDay(a: Workout, b: Workout): boolean {
  if (a.templateId && a.templateId === b.templateId) return true;
  if (a.templateName && b.templateName) return a.templateName === b.templateName;
  return !a.templateId && !b.templateId;
}

/** Alle früheren Einträge derselben Übung, neueste zuerst. */
export function pastEntries(lib: Library, current: Workout, entry: WorkoutEntry): { workout: Workout; entry: WorkoutEntry }[] {
  const type = entryType(lib, entry);
  const matches = (e: WorkoutEntry) =>
    (entry.isCustom ? !!e.isCustom && e.customName === entry.customName : !e.isCustom && e.exId === entry.exId) &&
    entryType(lib, e) === type &&
    e.sets.length > 0;
  return lib.workouts
    .filter((w) => w.id !== current.id)
    .flatMap((w) => {
      const found = w.exercises.find(matches);
      return found ? [{ workout: w, entry: found }] : [];
    })
    .sort((a, b) => started(b.workout) - started(a.workout));
}

/**
 * Letzte Werte einer Übung. Der gleiche Trainingstag (z. B. "Upper") zählt
 * zuerst; nur wenn die Übung dort noch nie dran war, das neueste Training überhaupt.
 */
export function lastTime(lib: Library, current: Workout, entry: WorkoutEntry): LastTime | null {
  const past = pastEntries(lib, current, entry);
  if (!past.length) return null;
  const sameDay = past.find((p) => isSameDay(p.workout, current));
  const { workout: source, entry: found } = sameDay ?? past[0];
  return {
    sets: found.sets,
    note: found.note,
    date: started(source),
    otherDay: sameDay ? null : (source.templateName ?? ''),
    restSec: found.restSec,
  };
}

/** Vergleichssatz: der erste Arbeitssatz gehört zum ersten Arbeitssatz, nicht zum ersten Aufwärmsatz. */
export function ghostSet(sets: WorkoutSet[], index: number, last: LastTime | null): WorkoutSet | undefined {
  const kind = (s: WorkoutSet) => s.type ?? 'N';
  const own = kind(sets[index]);
  const position = sets.slice(0, index).filter((s) => kind(s) === own).length;
  return last?.sets.filter((s) => kind(s) === own)[position];
}

/** Leere Sätze wie beim letzten Mal, damit man nur noch eintragen oder abhaken muss. */
export function preparedSets(lib: Library, current: Workout, entry: WorkoutEntry): WorkoutSet[] {
  const type = entryType(lib, entry);
  const last = lastTime(lib, current, entry);
  const sets = last ? last.sets.map((s) => blankSet(type, s)) : [blankSet(type)];
  // Im Deload und beim Wiedereinstieg sind weniger Sätze Absicht.
  if (inDeload(lib, current.startTime) || easeInHint(lib, current)) return sets;
  // Sonst mindestens so viele Arbeitssätze wie geplant, vor einem Dropsatz am Ende.
  const isWork = (s: WorkoutSet) => (s.type ?? 'N') === 'N';
  const missing = (entryTarget(lib, current, entry)?.sets ?? 0) - sets.filter(isWork).length;
  const after = sets.findLastIndex(isWork) + 1 || sets.length;
  return [...sets.slice(0, after), ...Array.from({ length: Math.max(0, missing) }, () => blankSet(type)), ...sets.slice(after)];
}

/** Bereitet ein frisch gestartetes Training oder eine neue Übung vor. */
export function prepareEntry(lib: Library, current: Workout, entry: WorkoutEntry): WorkoutEntry {
  const restSec = entry.restSec ?? lastTime(lib, current, entry)?.restSec;
  return { ...entry, sets: preparedSets(lib, current, entry), ...(restSec ? { restSec } : {}) };
}

/* ---- Nach einer Pause ---- */

const PAUSE_MODES = ['sick', 'vacation', 'travel'];
const DAY_MS = 86_400_000;
const OLD_DAYS = 14;
/** Nach einer eingetragenen Abwesenheit reicht eine kürzere Lücke (wie js/comeback.js). */
const OLD_DAYS_ABSENT = 7;
const COMEBACK_EXPIRE_DAYS = 21;

const isGym = (lib: Library, w: Workout) => workoutDomain(lib, w) !== 'mobility';

function dayKey(time: number): string {
  const d = new Date(time);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

/** Krank, Urlaub oder unterwegs am Tag des Trainings. */
function pauseMode(lib: Library, now: number): string | undefined {
  const { mode, absences } = lib.profile.weekStatus;
  const today = dayKey(now);
  const current = absences?.length
    ? absences.find((a) => PAUSE_MODES.includes(a.mode ?? '') && !!a.from && a.from <= today && today <= (a.to ?? today))?.mode
    : mode;
  return PAUSE_MODES.includes(current ?? '') ? current : undefined;
}

/** Entlastungswoche, als Wochenmodus oder im Kalender eingetragen. */
export function inDeload(lib: Library, time: number): boolean {
  const { mode, absences } = lib.profile.weekStatus;
  const day = dayKey(time);
  if (absences?.some((a) => a.mode === 'deload' && !!a.from && a.from <= day && day <= (a.to ?? day))) return true;
  return mode === 'deload' && day === dayKey(Date.now());
}

/** Den Status beendet nur die Web-App. Abgeschlossene und abgelaufene Wiedereinstiege zählen hier trotzdem nicht mehr. */
function inComeback(lib: Library, now: number): boolean {
  const { comeback } = lib.profile.weekStatus;
  if (comeback?.status !== 'active') return false;
  const begin = Number(comeback.startedAt) || 0;
  const since = lib.workouts.filter((w) => isGym(lib, w) && started(w) >= begin).map(started);
  if (comeback.sessions && since.length >= comeback.sessions) return false;
  if (comeback.expiresAt) return now <= Number(comeback.expiresAt);
  return now - Math.max(begin, ...since) <= COMEBACK_EXPIRE_DAYS * DAY_MS;
}

/** Gab es nach diesen Werten eine Trainingspause? Mobility allein zählt nicht als Training. */
function pausedSince(lib: Library, date: number, now: number): boolean {
  const absent = lib.profile.weekStatus.absences?.some(
    (a) => PAUSE_MODES.includes(a.mode ?? '') && !!a.from && a.from <= dayKey(now) && (a.to ?? dayKey(now)) >= dayKey(date),
  );
  if (absent && now - date >= OLD_DAYS_ABSENT * DAY_MS) return true;
  const times = [date, ...lib.workouts.filter((w) => isGym(lib, w) && started(w) > date && started(w) < now).map(started), now]
    .sort((a, b) => a - b);
  return times.some((time, i) => i > 0 && time - times[i - 1] > OLD_DAYS * DAY_MS);
}

/**
 * Alte Werte trägt die App nicht per Haken ein, man wählt sie selbst. Geprüft
 * wird je Übung: Am zweiten Tag nach einer Pause sind die Werte einer anderen
 * Übung immer noch von davor.
 */
export function valuesAreOld(lib: Library, current: Workout, date: number): boolean {
  const now = started(current);
  return !!pauseMode(lib, now) || inComeback(lib, now) || now - date > OLD_DAYS * DAY_MS || pausedSince(lib, date, now);
}

/** Hinweis über dem Training: noch krank gemeldet, oder nach einer Pause. */
export function easeInHint(lib: Library, current: Workout): 'sick' | 'break' | null {
  const now = started(current);
  const mode = pauseMode(lib, now);
  if (mode === 'sick') return 'sick';
  if (mode || inComeback(lib, now)) return 'break';
  const affected = current.exercises.some((e) => {
    const last = lastTime(lib, current, e);
    return !!last && pausedSince(lib, last.date, now);
  });
  return affected ? 'break' : null;
}

/* ---- Rekorde ---- */

export interface PersonalRecord {
  name: string;
  kind: 'weight' | 'e1rm' | 'reps';
  value: number;
}

export interface Best {
  weight: number;
  /** Geschätztes Maximalgewicht */
  e1rm: number;
  /** Meiste Wiederholungen ohne Zusatzgewicht */
  reps: number;
}

/** Rundung beim Umrechnen von lbs ist kein Rekord. */
const WEIGHT_TOLERANCE_KG = 0.05;
/** Darüber wird die Schätzung zu ungenau. */
const E1RM_MAX_REPS = 10;
const epley = (weight: number, reps: number) => (reps === 1 ? weight : weight * (1 + reps / 30));

/**
 * `past`: Bei früheren langen Sätzen zählen 10 Wiederholungen. So gilt 80 × 8
 * nach 80 × 12 nicht als Rekord, und zu hoch geschätzt wird auch nichts.
 */
function best(sets: WorkoutSet[], past = false): Best {
  let weight = 0;
  let e1rm = 0;
  let reps = 0;
  for (const s of sets) {
    const w = Number(s.weight) || 0;
    const r = Number(s.reps) || 0;
    if (s.type === 'W' || r <= 0) continue;
    if (w <= 0) {
      reps = Math.max(reps, r);
      continue;
    }
    weight = Math.max(weight, w);
    if (past || r <= E1RM_MAX_REPS) e1rm = Math.max(e1rm, epley(w, Math.min(r, E1RM_MAX_REPS)));
  }
  return { weight, e1rm, reps };
}

/** Bestwert der Übung vor dem laufenden Training, sonst null (der erste Satz ist kein Rekord). */
export function previousBest(lib: Library, current: Workout, entry: WorkoutEntry): Best | null {
  if (entry.isCustom || !entry.exId || entryType(lib, entry) !== 'strength' || isAssisted(lib, entry)) return null;
  if (entryDomain(lib, entry, current) === 'mobility') return null;
  const sets = lib.workouts
    .filter((w) => w.id !== current.id && started(w) < started(current))
    .flatMap((w) => w.exercises)
    .filter((e) => !e.isCustom && e.exId === entry.exId && entryType(lib, e) === 'strength')
    .flatMap((e) => e.sets);
  const result = best(sets, true);
  // Beim Körpergewicht zählt nur, was dazukommt: daraus lässt sich kein Maximum schätzen.
  if (isBodyweight(lib, entry)) result.e1rm = 0;
  // Fehlt sonst das Gewicht, wurde es wohl nur vergessen.
  else if (result.weight > 0) result.reps = 0;
  return result.weight > 0 || result.reps > 0 ? result : null;
}

/** Bestwerte zusammengefasst: früher und heute. */
export function bestOf(before: Best, sets: WorkoutSet[]): Best {
  const now = best(sets, true);
  // Ohne früheren Wert bleibt es bei 0: Der erste Satz ist kein Rekord.
  const top = (key: keyof Best) => (before[key] ? Math.max(before[key], now[key]) : 0);
  return { weight: top('weight'), e1rm: top('e1rm'), reps: top('reps') };
}

export function recordIn(sets: WorkoutSet[], before: Best | null, name: string): PersonalRecord | null {
  if (!before) return null;
  const now = best(sets);
  if (before.weight && now.weight > before.weight + WEIGHT_TOLERANCE_KG) return { name, kind: 'weight', value: now.weight };
  if (before.e1rm && now.e1rm > before.e1rm * 1.001) return { name, kind: 'e1rm', value: Math.round(now.e1rm) };
  if (before.reps && now.reps > before.reps) return { name, kind: 'reps', value: now.reps };
  return null;
}

/* ---- Beenden ---- */

export interface Summary {
  minutes: number;
  exercises: number;
  /** Arbeitssätze ohne Mobility; Aufwärmsätze zählen getrennt. */
  sets: number;
  warmups: number;
  mobility: Mobility;
  /** null, wenn Körpergewichtsübungen dabei sind: ihr Gewicht kennt diese App noch nicht. */
  volumeKg: number | null;
  records: PersonalRecord[];
}

export const entryHasData = (e: WorkoutEntry) =>
  e.sets.some(setHasData) || Number(e.timerSec) > 0 || (e.hiitSets?.length ?? 0) > 0;

/** Zählt, was beim Beenden wegfällt oder noch nicht abgehakt ist. */
export function openItems(workout: Workout) {
  return {
    hasData: workout.exercises.some(entryHasData),
    emptyExercises: workout.exercises.filter((e) => !entryHasData(e)).length,
    checkedSets: workout.exercises.flatMap((e) => e.sets).filter((s) => setHasData(s) && s.done).length,
    /** Gewicht eingetragen, aber keine Wiederholungen oder Zeit: fällt beim Beenden weg. */
    incompleteSets: workout.exercises.flatMap((e) => e.sets).filter((s) => !setHasData(s) && Number(s.weight) > 0).length,
    uncheckedSets: workout.exercises.flatMap((e) => e.sets).filter((s) => setHasData(s) && !s.done).length,
  };
}

const FORGOTTEN_MS = 6 * 3_600_000;

/**
 * Ende des Trainings. Wer vergessen hat zu beenden, bekommt die Zeit des letzten
 * abgehakten Satzes, sonst wie in der Web-App eine Schätzung: 3 Minuten je Satz.
 */
export function endTimeOf(workout: Workout, now = Date.now()): number {
  if (now - started(workout) < FORGOTTEN_MS) return now;
  const lastDone = Math.max(0, ...workout.exercises.flatMap((e) => e.sets.map((s) => Number(s.doneAt) || 0)));
  if (lastDone) return lastDone;
  const sets = workout.exercises.flatMap((e) => e.sets).filter(setHasData).length;
  const intervals = workout.exercises.flatMap((e) => e.hiitSets ?? []).reduce((sum, s) => sum + (Number(s.totalSec) || 0), 0);
  return started(workout) + Math.min(180, Math.max(15, sets * 3 + intervals / 60)) * 60_000;
}

/**
 * Leere Sätze und Übungen fallen weg; Typ und Name der Übung werden im Eintrag
 * festgehalten. `keepUnchecked: false` lässt auch nicht abgehakte Sätze weg.
 */
export function finishWorkout(
  lib: Library, workout: Workout, { keepUnchecked = true, now = Date.now() } = {},
): Workout {
  const keep = (s: WorkoutSet) => setHasData(s) && (keepUnchecked || !!s.done);
  const exercises = workout.exercises
    .map(({ key: _key, ...e }) => {
      const name = findExercise(lib, e.exId)?.name;
      return {
        ...e,
        exType: entryType(lib, e),
        ...(e.isCustom || !name ? {} : { exName: name }),
        sets: e.sets.filter(keep).map(({ key: _setKey, holdAt: _hold, ...s }) => s),
      };
    })
    .filter(entryHasData);
  const done: Workout = { ...workout, exercises, endTime: endTimeOf(workout, now), updated_at: now };
  done.domain = workoutDomain(lib, done);
  return done;
}

const entriesIn = (lib: Library, workout: Workout, domain: 'gym' | 'mobility') =>
  workout.exercises.filter((e) => entryDomain(lib, e, workout) === domain);
const gymSets = (lib: Library, workout: Workout): WorkoutSet[] => entriesIn(lib, workout, 'gym').flatMap((e) => e.sets);

/** Arbeitssätze für den Verlauf, ohne Mobility. */
export const workSets = (lib: Library, workout: Workout): number =>
  gymSets(lib, workout).filter((s) => s.type !== 'W').length;

export interface Mobility {
  minutes: number;
  /** Sätze ohne Zeit, zum Beispiel Wiederholungen */
  sets: number;
}

/** Dehnen und andere Mobility zählt in Minuten statt in Arbeitssätzen. */
export function mobilityOf(lib: Library, workouts: Workout[]): Mobility {
  const entries = workouts.flatMap((w) => entriesIn(lib, w, 'mobility'));
  const sets = entries.flatMap((e) => e.sets);
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const seconds = sum(sets.map(setSeconds)) +
    sum(entries.map((e) => (Number(e.timerSec) || 0) + sum((e.hiitSets ?? []).map((h) => Number(h.totalSec) || 0))));
  return {
    minutes: seconds ? Math.max(1, Math.round(seconds / 60)) : 0,
    sets: sets.filter((s) => s.type !== 'W' && !setSeconds(s)).length,
  };
}

function setSeconds(s: WorkoutSet): number {
  if (Number(s.minutes)) return Number(s.minutes) * 60;
  return Number(s.secs) || parseDuration(runTimeText(String(s.time ?? '')) ?? '') || 0;
}

/** Diese Woche ab Montag. Reine Mobility zählt nicht als Training. */
export function thisWeek(lib: Library, now = new Date()): { workouts: number; mobility: Mobility } {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + offset).getTime();
  const week = lib.workouts.filter((w) => started(w) >= day(0) && started(w) < day(7));
  return {
    workouts: week.filter((w) => isGym(lib, w)).length,
    mobility: mobilityOf(lib, week),
  };
}

export function summarize(lib: Library, workout: Workout): Summary {
  const bodyweight = workout.exercises.some((e) => entryType(lib, e) === 'strength' && isBodyweight(lib, e));
  const all = gymSets(lib, workout);
  const sets = all.filter((s) => s.type !== 'W');
  const volume = sets.reduce((sum, s) => sum + (Number(s.weight) || 0) * (Number(s.reps) || 0), 0);
  return {
    minutes: Math.max(1, Math.round(((workout.endTime ?? started(workout)) - started(workout)) / 60000)),
    exercises: workout.exercises.length,
    sets: sets.length,
    warmups: all.length - sets.length,
    mobility: mobilityOf(lib, [workout]),
    volumeKg: bodyweight || volume === 0 ? null : volume,
    records: workout.exercises
      .map((e) => recordIn(e.sets, previousBest(lib, workout, e), entryName(lib, e)))
      .filter((r): r is PersonalRecord => r !== null),
  };
}

/* ---- Ins Konto übernehmen ---- */

/**
 * Vorlage ohne Konto → Konto. Ohne Konto gibt es nur die Standardübungen, im Konto
 * werden sie am Namen wiedererkannt. null, wenn dort eine fehlt.
 */
export function adoptTemplate(template: Template, account: Library): Template | null {
  const guest = emptyLibrary();
  const ids = new Map<string, string>();
  for (const id of template.exerciseIds) {
    const name = findExercise(guest, id)?.name;
    const found = findExercise(account, id)?.name === name ? id : account.exercises.find((e) => e.name === name)?.id;
    if (!name || !found) return null;
    ids.set(id, found);
  }
  const targets = Object.entries(template.targets ?? {}).flatMap(([id, target]) => (ids.has(id) ? [[ids.get(id)!, target]] : []));
  return { ...template, exerciseIds: template.exerciseIds.map((id) => ids.get(id)!), targets: Object.fromEntries(targets) };
}

/**
 * Training ohne Konto → Konto. Die Standardübungen haben feste IDs. Heißt die
 * Übung im Konto anders oder fehlt sie, wird der Eintrag eine freie Übung mit
 * ihrem Namen, damit er nicht unter einer fremden Übung landet.
 */
export function adoptWorkout(workout: Workout, account: Library): Workout {
  const guest = emptyLibrary();
  return {
    ...workout,
    exercises: workout.exercises.map((e) => {
      if (e.isCustom) return e;
      const name = findExercise(guest, e.exId)?.name;
      if (!name || findExercise(account, e.exId)?.name === name) return e;
      const { exId: _exId, ...rest } = e;
      const exType = entryType(guest, e);
      // Ältere Versionen der Web-App erkennen den Typ nur an der Kategorie.
      const customCategory = { cardio: 'Cardio', stretch: 'Dehnen' }[exType as string];
      return { ...rest, isCustom: true, customName: name, exType, ...(customCategory ? { customCategory } : {}) };
    }),
  };
}
