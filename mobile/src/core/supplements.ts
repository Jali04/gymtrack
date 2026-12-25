// Supplements: was an einem Tag dran ist, wie lange der Vorrat reicht und wie regelmäßig jemand sie nimmt.
// Fälligkeit, Pausen und Vorrat rechnen wie js/supplements.js, siehe tests/supplements.test.ts.
import { dayKey, dayTime, daysBetween, shiftDay } from './ease';
import { parseNum, type Lang } from './format';
import type { Library, Supplement, SupplementLog } from './types';

export const TIMES = ['morgens', 'mittags', 'vor_training', 'nach_training', 'abends', 'egal'] as const;
export const FORMS = ['capsule', 'tablet', 'powder', 'liquid'] as const;
export const FREQUENCIES = ['daily', 'weekdays', 'every_x_days'] as const;
export type Time = (typeof TIMES)[number];
/** So viele Tage vorher lohnt sich das Nachbestellen. */
export const LOW_DAYS = 7;
const WINDOW = 30;

export const supplementsOf = (lib: Library): Supplement[] =>
  [...(lib.supplements ?? [])].sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
export const timeOf = (s: Supplement): Time => TIMES.find((x) => x === s.time) ?? 'egal';

/* ---- Einnahmen ---- */

export interface Intakes {
  /** Alle Haken, auch zwei am selben Tag. Danach rechnet der Vorrat. */
  total: number;
  days: Set<string>;
}
const NONE: Intakes = { total: 0, days: new Set() };

// Der Verlauf wird nie verändert, nur ersetzt. Je Fassung genügt ein Durchgang.
const counted = new WeakMap<SupplementLog[], Map<string, Intakes>>();
export function intakesOf(lib: Library, id: string): Intakes {
  const logs = lib.supplement_log;
  if (!logs) return NONE;
  let all = counted.get(logs);
  if (!all) {
    all = new Map();
    for (const x of logs) {
      if (!x.taken) continue;
      const one = all.get(x.suppId) ?? { total: 0, days: new Set<string>() };
      one.total++;
      one.days.add(x.date);
      all.set(x.suppId, one);
    }
    counted.set(logs, all);
  }
  return all.get(id) ?? NONE;
}

/** Fest je Supplement und Tag: Haken zwei Geräte dasselbe ab, wird daraus eine Zeile. */
export const logId = (suppId: string, day: string) => `suplog_${suppId}_${day}`;

/* ---- Fällig ---- */

const pausesOf = (s: Supplement) => s.state.pauses.filter((p) => p && p.from != null);

export function isPausedOn(s: Supplement, day: string): boolean {
  const pauses = pausesOf(s);
  // Der Tag, an dem es weitergeht, zählt wieder.
  if (pauses.some((p) => day >= dayKey(p.from) && (!p.to || day < dayKey(p.to)))) return true;
  // Pausiert, bevor es Zeiträume gab.
  return !s.state.active && pauses.every((p) => p.to);
}

export const pausedSince = (s: Supplement): number | null => (s.state.active ? null : pausesOf(s).find((p) => !p.to)?.from ?? null);

const existsOn = (s: Supplement, day: string) => day >= dayKey(s.createdAt) && !isPausedOn(s, day);

export function isDueOn(s: Supplement, day: string, taken: Intakes): boolean {
  if (!existsOn(s, day)) return false;
  const { frequency, days, every } = s.plan;
  if (frequency === 'weekdays') return !!days?.includes(new Date(dayTime(day)).getDay());
  if (frequency === 'every_x_days') {
    let last = '';
    for (const d of taken.days) if (d < day && d > last) last = d;
    return !last || day >= shiftDay(last, every || 1);
  }
  return true;
}

export interface DayItem {
  supplement: Supplement;
  due: boolean;
  taken: boolean;
}
/** Was an diesem Tag dran oder schon genommen ist, und die übrigen aktiven. */
export function dayPlan(lib: Library, day: string): { items: DayItem[]; others: Supplement[] } {
  const items: DayItem[] = [];
  const others: Supplement[] = [];
  for (const supplement of supplementsOf(lib)) {
    const intakes = intakesOf(lib, supplement.id);
    const taken = intakes.days.has(day);
    const due = isDueOn(supplement, day, intakes);
    if (due || taken) items.push({ supplement, due, taken });
    // Auch vor dem Tag, an dem es angelegt wurde: Vielleicht wurde es da schon genommen.
    else if (!isPausedOn(supplement, day)) others.push(supplement);
  }
  return { items, others };
}

/**
 * Für das Zeichen am Tab: was an diesem Tag noch offen ist und ob davon etwas knapp wird. Nur was an dem Tag dran
 * ist, denn dort sieht man auch den Grund. Ist es leer, warnt die Zeile, sonst bliebe das Zeichen für immer stehen.
 */
export function dayNotice(lib: Library, day: string): { open: number; low: boolean } {
  const due = dayPlan(lib, day).items.filter((x) => x.due);
  return {
    open: due.filter((x) => !x.taken).length,
    low: due.some(({ supplement: s }) => ['low', 'last'].includes(stockOf(s, intakesOf(lib, s.id))?.level ?? '')),
  };
}

/** An wie vielen der Tage, an denen es dran war. Heute zählt erst, wenn es genommen ist. */
export function regularity(s: Supplement, taken: Intakes, today: string): { taken: number; of: number } | null {
  const days = Array.from({ length: WINDOW }, (_, i) => shiftDay(today, -i))
    .filter((d) => existsOn(s, d) && (d !== today || taken.days.has(d)));
  // Bei einem Rhythmus so lang wie das Fenster käme es auf den einzelnen Tag an.
  if (!days.length || (s.plan.frequency === 'every_x_days' && Number(s.plan.every) >= WINDOW)) return null;
  if (s.plan.frequency === 'every_x_days') {
    // Jede Einnahme verschiebt die nächste. Gezählt wird, wie viele in die Zeit gepasst hätten.
    const of = Math.max(1, Math.floor(days.length / (s.plan.every || 1)));
    return { taken: Math.min(of, days.filter((d) => taken.days.has(d)).length), of };
  }
  const due = days.filter((d) => isDueOn(s, d, taken));
  return due.length ? { taken: due.filter((d) => taken.days.has(d)).length, of: due.length } : null;
}

/* ---- Vorrat ---- */

// Sonst bliebe nach 100 × 0,1 g ein Krümel übrig.
const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** null bei freiem Text wie „1 Messlöffel“. Damit lässt sich kein Vorrat ausrechnen. */
export function doseOf(s: Supplement): number | null {
  const n = Number(s.dose.amount);
  return n > 0 ? n : null;
}

/** Größer als null, höchstens vier Nachkommastellen, mit Komma oder Punkt. „1.000“ könnte eins oder tausend heißen und gilt nicht. */
export function parseAmount(text: string, lang: Lang, max = 100_000): number | null {
  const thousands = lang === 'de' ? /^[1-9]\d{0,2}\.\d{3}$/ : /^[1-9]\d{0,2},\d{3}$/;
  if (!/^(\d+([.,]\d{1,4})?|[.,]\d{1,4})$/.test(text.trim()) || thousands.test(text.trim())) return null;
  const n = parseNum(text);
  return n && n > 0 && n <= max ? n : null;
}
/** Eine Packung in µg ergibt große Zahlen. */
export const MAX_STOCK = 1_000_000_000;

const GRAMS: Record<string, number> = { g: 1, mg: 1e-3, 'µg': 1e-6 };
/** Womit sich ein Vorrat umrechnet, null wenn das nicht geht. Bei IE hängt es vom Stoff ab. */
export function unitFactor(from: string | null, to: string | null): number | null {
  if (from === to || !from) return 1;
  return to && GRAMS[from] && GRAMS[to] ? GRAMS[from] / GRAMS[to] : null;
}

/** Was laut App noch da ist, in der Einheit der Menge */
export function restOf(s: Supplement, taken: Intakes): number | null {
  if (!s.dose.stock) return null;
  return round(Math.max(0, s.dose.stock - Math.max(0, taken.total - s.dose.takenThen) * (doseOf(s) ?? 0)));
}

function perWeek({ plan }: Supplement): number {
  if (plan.frequency === 'weekdays') return plan.days?.length ?? 0;
  return plan.frequency === 'every_x_days' ? 7 / Math.max(1, plan.every || 1) : 7;
}

export interface Stock {
  rest: number;
  /** Tage, die er noch reicht. null, wenn es sich nicht ausrechnen lässt */
  days: number | null;
  level: 'ok' | 'low' | 'last' | 'empty';
}
export function stockOf(s: Supplement, taken: Intakes): Stock | null {
  const rest = restOf(s, taken);
  const dose = doseOf(s);
  if (rest == null) return null;
  if (!dose) return { rest, days: null, level: 'ok' };
  const intakes = servings(rest, dose);
  const week = perWeek(s);
  const days = week ? Math.floor(round((intakes * 7) / week)) : null;
  // Bei „alle zwei Wochen“ reicht auch die letzte Portion noch länger als eine Woche.
  return { rest, days, level: intakes < 1 ? 'empty' : intakes === 1 ? 'last' : days != null && days <= LOW_DAYS ? 'low' : 'ok' };
}
export const servings = (rest: number, dose: number) => Math.floor(round(rest / dose));

/** Ab jetzt ist so viel da. null = nicht mitzählen */
export function withRest(s: Supplement, rest: number | null, taken: Intakes): Supplement {
  // Null als Bestand heißt in den Daten „zählt nicht mit“. Leer ist deshalb: eine Portion, und die ist genommen.
  const empty = rest === 0 ? doseOf(s) : null;
  return { ...s, dose: { ...s.dose, ...(empty ? { stock: empty, takenThen: taken.total - 1 } : { stock: rest || null, takenThen: taken.total }) } };
}

/** Eine neue Packung kommt zum Rest dazu. */
export const refilled = (s: Supplement, amount: number, taken: Intakes): Supplement =>
  withRest(s, round((restOf(s, taken) ?? 0) + amount), taken);

/** Die neue Menge gilt ab jetzt. Der Vorrat wird vorher mit der alten abgerechnet und wenn möglich umgerechnet. */
export function withDose(s: Supplement, { amount, unit }: Pick<Supplement['dose'], 'amount' | 'unit'>, taken: Intakes): Supplement {
  if (amount === s.dose.amount && unit === s.dose.unit) return s;
  const next = { ...s, dose: { ...s.dose, amount, unit } };
  const rest = restOf(s, taken);
  const factor = unitFactor(s.dose.unit, unit);
  return rest == null ? next : withRest(next, factor && round(rest * factor), taken);
}

/* ---- Pausieren ---- */

/** Der Verlauf bleibt, Pausentage gelten nicht als verpasst (wie _setSuppActive in der Web-App). */
export function withActive(s: Supplement, active: boolean, now = Date.now()): Supplement {
  if (s.state.active === active) return s;
  const { pauses } = s.state;
  if (!active) return { ...s, state: { active, pauses: [...pauses, { from: now, to: null }] } };
  const open = pauses.findIndex((p) => p && !p.to);
  if (open >= 0) {
    const sameDay = dayKey(pauses[open].from) === dayKey(now);
    return { ...s, state: { active, pauses: pauses.flatMap((p, i) => (i !== open ? [p] : sameDay ? [] : [{ ...p, to: now }])) } };
  }
  // Pausiert, bevor es Zeiträume gab: Die letzte Änderung ist die beste Schätzung.
  const since = s.updated_at && daysBetween(dayKey(s.updated_at), dayKey(now)) > 0 ? [{ from: s.updated_at, to: now }] : [];
  return { ...s, state: { active, pauses: [...pauses, ...since] } };
}
