// Eigene Sportarten (Lab). Eine Sportart sagt nur, was man einträgt. Eine Einheit ist ein
// normales Training mit einem Satz vom Typ „time“, damit Verlauf, Wochenziel und Web-App sie kennen.
import { fold } from './exercises';
import { numberText, parseNum, type Lang } from './format';
import type { Library, Sport, SportField, Workout, WorkoutEntry, WorkoutSet } from './types';

export const BLOCKS = ['distance', 'rounds', 'counter', 'grade', 'focus'] as const;
export type Block = (typeof BLOCKS)[number];
/** Dauer und Anstrengung gibt es immer, dazu höchstens so viele. */
export const MAX_BLOCKS = 3;
export const MAX_NAME = 40;
export const MAX_FIELD_NAME = 20;
export const MAX_OPTIONS = 8;
export const MAX_GRADE = 12;
export const MAX_HOURS = 24;
export const EFFORT = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/** Ein Baustein, wie ihn die App anzeigt */
export interface Field extends SportField {
  kind: Block;
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? Array.from(v.replace(/\s+/g, ' ').trim()).slice(0, max).join('').trim() : '');
/** Ein Komma trennt die Auswahl, im Namen selbst darf es deshalb nicht stehen. */
export const cleanOptions = (all: unknown): string[] =>
  [...new Map((Array.isArray(all) ? all : []).map((x) => text(typeof x === 'string' ? x.replace(/,/g, ' ') : x, MAX_FIELD_NAME)).filter(Boolean).map((x) => [fold(x), x])).values()].slice(0, MAX_OPTIONS);

const isBlock = (kind: unknown): kind is Block => BLOCKS.includes(kind as Block);
const ID = /^[a-z][a-z0-9_]{0,23}$/;

/** Was diese App davon kennt, jede Art einmal. Aus dem Konto oder einer Datei kann dort alles stehen. */
export function fieldsOf(raw: unknown): Field[] {
  const seen = new Set<string>();
  const kinds = new Set<Block>();
  return (Array.isArray(raw) ? raw : []).flatMap((x): Field[] => {
    if (!x || !isBlock(x.kind) || typeof x.id !== 'string' || !ID.test(x.id) || x.id === 'effort' || x.id in {} || seen.has(x.id) || kinds.has(x.kind)) return [];
    const name = text(x.name, MAX_FIELD_NAME);
    const options = cleanOptions(x.options);
    if ((x.kind === 'counter' && !name) || (x.kind === 'focus' && !options.length)) return [];
    seen.add(x.id);
    kinds.add(x.kind);
    return [{
      id: x.id, kind: x.kind,
      ...(x.kind === 'counter' && { name }),
      ...(x.kind === 'distance' && { unit: x.unit === 'm' ? 'm' as const : 'km' as const }),
      ...(x.kind === 'focus' && { options }),
    }];
  }).slice(0, MAX_BLOCKS);
}

/** Bausteine nach dem Bearbeiten. Was das Formular nicht zeigt, etwa aus einer neueren Fassung, bleibt erhalten. */
export function mergeFields(old: Sport | undefined, edited: Field[]): SportField[] {
  const raw = old?.fields ?? [];
  const shown = fieldsOf(raw);
  if (JSON.stringify(shown) === JSON.stringify(edited)) return raw;
  const taken = new Set([...shown, ...edited].map((f) => f.id));
  return [...edited.map((f) => ({ ...raw.find((x) => x?.id === f.id), ...f })), ...raw.filter((x) => !taken.has(x?.id))];
}

export const sportOf = (lib: Library, id: string | undefined) => lib.sports?.find((x) => x.id === id);
export const isSportEntry = (e: WorkoutEntry) => typeof e.sportId === 'string' && !!e.isCustom;
/** Ein Training, das nur aus einer Einheit besteht */
export const isUnit = ({ exercises: [e, ...more] }: Workout) => !!e && !more.length && e.sets.length === 1 && isSportEntry(e);

/** Einheiten einer Sportart, neueste zuerst */
export const unitsOf = (lib: Library, sportId: string): Workout[] =>
  lib.workouts.filter((w) => w.exercises.some((e) => isSportEntry(e) && e.sportId === sportId)).sort((a, b) => b.startTime - a.startTime);

/** Zuletzt gemachte oben, dann nach dem Namen */
export function sortedSports(lib: Library): { sport: Sport; last: Workout | null }[] {
  const last = new Map<string, Workout>();
  for (const w of lib.workouts) {
    for (const e of w.exercises) if (isSportEntry(e) && w.startTime > (last.get(e.sportId!)?.startTime ?? 0)) last.set(e.sportId!, w);
  }
  return (lib.sports ?? []).map((sport) => ({ sport, last: last.get(sport.id) ?? null }))
    .sort((a, b) => (b.last?.startTime ?? 0) - (a.last?.startTime ?? 0) || a.sport.name.localeCompare(b.sport.name));
}

/* ---- Werte ---- */

const MOST: Partial<Record<Block, number>> = { rounds: 999, counter: 9999 };
/** Höchste erlaubte Zahl. Text und Auswahl haben keine. */
export const mostOf = ({ kind, unit }: Field): number | null => (kind === 'distance' ? (unit === 'm' ? 99_999 : 999) : MOST[kind] ?? null);

/** null = leer gelassen, undefined = nicht lesbar */
export function valueFrom(field: Field, input: string): number | string | null | undefined {
  const raw = input.trim();
  if (!raw) return null;
  const most = mostOf(field);
  if (most == null) return field.kind === 'grade' ? text(raw, MAX_GRADE) : raw;
  const n = parseNum(raw);
  if (n == null || n < 0 || n > most || (field.kind === 'distance' ? n > 0 && n < 0.01 : !Number.isInteger(n))) return undefined;
  return n || null;
}

const KEY = 'x_';

export interface UnitData {
  secs: number;
  effort: number | null;
  /** Wert je Baustein, leer gelassene fehlen */
  values: Record<string, number | string>;
}

/** Was in einer Einheit steht. Die Bausteine kommen aus der Einheit: Die Sportart kann sich seitdem geändert haben. */
export function unitOf(entry: WorkoutEntry): UnitData & { fields: Field[] } {
  let raw: unknown = [];
  try {
    raw = JSON.parse(String(entry.sportFields ?? '[]'));
  } catch { /* Dann bleibt es bei Dauer und Anstrengung. */ }
  const fields = fieldsOf(raw);
  const set = entry.sets[0] ?? {};
  const effort = Number(set[`${KEY}effort`]);
  const values: UnitData['values'] = {};
  for (const f of fields) {
    const v = set[KEY + f.id];
    if (mostOf(f) != null ? Number(v) > 0 : typeof v === 'string' && v) values[f.id] = mostOf(f) != null ? Number(v) : String(v);
  }
  return { fields, secs: entry.sets.reduce((sum, s) => sum + (Number(s.secs) || 0), 0), effort: effort >= 1 && effort <= 10 ? Math.round(effort) : null, values };
}

const WORDS = { de: { rounds: 'Runden', round: 'Runde', effort: 'Anstrengung' }, en: { rounds: 'rounds', round: 'round', effort: 'Effort' } };

/** „8 Runden“, „14 Routen“, „1,5 km“ oder nur der Text */
export function valueText({ kind, unit, name }: Field, value: number | string, lang: Lang): string {
  if (typeof value === 'string') return value;
  const n = numberText(value, lang);
  if (kind === 'distance') return `${n}\u00a0${unit}`;
  return `${n}\u00a0${kind === 'counter' ? name : WORDS[lang][value === 1 ? 'round' : 'rounds']}`;
}
/** Alles außer der Dauer, in der Reihenfolge der Sportart */
export function unitTexts(entry: WorkoutEntry, lang: Lang, withEffort = true): string[] {
  const { fields, values, effort } = unitOf(entry);
  return [...fields.filter((f) => values[f.id] != null).map((f) => valueText(f, values[f.id], lang)), ...(effort && withEffort ? [`${WORDS[lang].effort} ${effort}/10`] : [])];
}

const setFrom = ({ secs, effort, values }: UnitData): WorkoutSet => ({
  secs: Math.max(1, Math.round(secs)), done: true,
  ...(effort && { [`${KEY}effort`]: effort }),
  ...Object.fromEntries(Object.entries(values).map(([id, v]) => [KEY + id, v])),
});

/** Zählt als Mobility statt fürs Wochenziel: Daran erkennen es beide Apps. */
const MOBILITY = 'Mobility';

export function unitWorkout(sport: Sport, data: UnitData, { id, startTime, endTime }: { id: string; startTime: number; endTime: number }, now = Date.now()): Workout {
  return {
    id, date: startTime, startTime, endTime,
    exercises: [{
      isCustom: true, customName: sport.name, customCategory: sport.domain === 'mobility' ? MOBILITY : '', exType: 'time',
      sportId: sport.id, sportIcon: sport.icon, sportFields: JSON.stringify(fieldsOf(sport.fields)), sets: [setFrom(data)],
    }],
    templateId: null, templateName: sport.name, domain: sport.domain, updated_at: now,
  };
}

/** Zeitraum mit dieser Dauer. Das Ende liegt nie in der Zukunft, dann rückt der Anfang nach vorn. */
export function spanFrom(start: number, secs: number, now: number): { startTime: number; endTime: number } {
  const startTime = Math.min(start, Math.max(start, now) - secs * 1000);
  return { startTime, endTime: startTime + secs * 1000 };
}

/** Korrigierte Werte. Was diese App nicht kennt oder seit dem Öffnen (`opened`) niemand hier geändert hat, bleibt stehen. */
export function withUnit(workout: Workout, edited: UnitData, opened?: UnitData, at = Date.now()): Workout {
  const [entry] = workout.exercises;
  const now = unitOf(entry);
  const pick = <T>(mine: T, before: T, latest: T) => (opened && mine === before ? latest : mine);
  const data: UnitData = {
    secs: pick(edited.secs, opened?.secs, now.secs)!, effort: pick(edited.effort, opened?.effort, now.effort) ?? null,
    values: Object.fromEntries(now.fields.flatMap(({ id }) => {
      const value = pick(edited.values[id], opened?.values[id], now.values[id]);
      return value == null ? [] : [[id, value]];
    })),
  };
  const cleared = new Set(['effort', ...now.fields.map((f) => f.id)].map((id) => KEY + id));
  const kept = Object.fromEntries(Object.entries(entry.sets[0]).filter(([k]) => !cleared.has(k)));
  const next = setFrom(data);
  // Die Dauer bestimmt auch das Ende, sonst zeigte der Verlauf eine andere Zeit als die Einheit.
  const span = next.secs === entry.sets[0].secs ? { startTime: workout.startTime, endTime: workout.endTime } : spanFrom(workout.startTime, next.secs!, at);
  return { ...workout, ...span, date: span.startTime === workout.startTime ? workout.date : span.startTime, exercises: [{ ...entry, sets: [{ ...kept, ...next }] }] };
}

/* ---- Laufende Einheit ---- */

export interface LiveUnit {
  id: string;
  sportId: string;
  startedAt: number;
  /** Seit wann pausiert, null = läuft */
  pausedAt: number | null;
  pausedMs: number;
  /** Schon Eingetragenes, wie getippt */
  inputs: Record<string, string>;
  effort: number | null;
  /** Dauer von Hand, wie getippt. Fehlt sie, zählt die Uhr. */
  minutes?: string;
  /** Stand beim Start, falls die Sportart inzwischen anderswo gelöscht wurde */
  sport?: Sport;
}

export const newUnit = (id: string, sport: Sport, now: number): LiveUnit => ({ id, sportId: sport.id, sport, startedAt: now, pausedAt: null, pausedMs: 0, inputs: {}, effort: null });
export const unitMs = (u: LiveUnit, now: number) => Math.max(0, (u.pausedAt ?? now) - u.startedAt - u.pausedMs);
export const pauseUnit = (u: LiveUnit, now: number): LiveUnit => (u.pausedAt ? u : { ...u, pausedAt: Math.max(now, u.startedAt) });
export const resumeUnit = (u: LiveUnit, now: number): LiveUnit =>
  (u.pausedAt ? { ...u, pausedAt: null, pausedMs: u.pausedMs + Math.max(0, now - u.pausedAt) } : u);
/** So lange läuft kaum eine Einheit: Dann fragt die App nach der echten Dauer. */
export const isLong = (u: LiveUnit, now: number) => unitMs(u, now) > 6 * 3_600_000;

/* ---- Übernehmen aus Sicherung oder Gastbereich ---- */

/** Gleichnamige werden zusammengelegt. `ids`: alte Kennung → neue */
export function adoptSports(from: Sport[], own: Sport[]): { added: Sport[]; ids: Map<string, string> } {
  const added: Sport[] = [];
  const ids = new Map<string, string>();
  for (const sport of from) {
    const twin = own.find((x) => x.id === sport.id) ?? own.find((x) => !x.draft && fold(x.name) === fold(sport.name));
    if (twin) ids.set(sport.id, twin.id);
    else added.push(sport);
  }
  return { added, ids };
}
export const withSportIds = (workout: Workout, ids: Map<string, string>): Workout => ({
  ...workout, exercises: workout.exercises.map((e) => (isSportEntry(e) && ids.has(e.sportId!) ? { ...e, sportId: ids.get(e.sportId!) } : e)),
});
