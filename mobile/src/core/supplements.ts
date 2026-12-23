// Supplements: was an einem Tag dran ist, wie lange der Vorrat reicht und wie regelmäßig jemand sie nimmt.
// Fälligkeit, Pausen und Vorrat rechnen wie js/supplements.js, siehe tests/supplements.test.ts.
import { dayKey, dayTime, daysBetween, shiftDay } from './ease';
import { parseNum } from './format';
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
    else if (existsOn(supplement, day)) others.push(supplement);
  }
  return { items, others };
}

/** An wie vielen der Tage, an denen es dran war. Heute zählt erst, wenn es genommen ist. */
export function regularity(s: Supplement, taken: Intakes, today: string): { taken: number; of: number } | null {
  const days = Array.from({ length: WINDOW }, (_, i) => shiftDay(today, -i))
    .filter((d) => existsOn(s, d) && (d !== today || taken.days.has(d)));
  if (!days.length) return null;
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
export function doseOf(s: Pick<Supplement, 'dose'>): number | null {
  const n = Number(s.dose.amount);
  return s.dose.amount != null && n > 0 ? n : null;
}

/** Größer als null, höchstens vier Nachkommastellen, mit Komma oder Punkt. */
export function parseAmount(text: string): number | null {
  if (!/^\s*\d+([.,]\d{1,4})?\s*$/.test(text)) return null;
  const n = parseNum(text);
  return n && n > 0 && n <= 100_000 ? n : null;
}

/** Was laut App noch da ist, in der Einheit der Menge */
export function restOf(s: Supplement, taken: Intakes): number | null {
  if (!s.stock.size) return null;
  return round(Math.max(0, s.stock.size - Math.max(0, taken.total - s.stock.takenThen) * (doseOf(s) ?? 0)));
}

function perWeek({ plan }: Supplement): number {
  if (plan.frequency === 'weekdays') return plan.days?.length ?? 0;
  return plan.frequency === 'every_x_days' ? 7 / Math.max(1, plan.every || 1) : 7;
}

export interface Stock {
  rest: number;
  /** Tage, die er noch reicht. null, wenn es sich nicht ausrechnen lässt */
  days: number | null;
  level: 'ok' | 'low' | 'empty';
}
export function stockOf(s: Supplement, taken: Intakes): Stock | null {
  const rest = restOf(s, taken);
  const dose = doseOf(s);
  if (rest == null) return null;
  if (!dose) return { rest, days: null, level: 'ok' };
  const intakes = Math.floor(round(rest / dose));
  const week = perWeek(s);
  const days = week ? Math.floor(round((intakes * 7) / week)) : null;
  return { rest, days, level: intakes < 1 ? 'empty' : days != null && days <= LOW_DAYS ? 'low' : 'ok' };
}

/** Ab jetzt ist so viel da. */
export const withRest = (s: Supplement, rest: number | null, taken: Intakes): Supplement =>
  ({ ...s, stock: { size: rest || null, takenThen: taken.total } });

/** Eine neue Packung kommt zum Rest dazu. */
export const refilled = (s: Supplement, amount: number, taken: Intakes): Supplement =>
  withRest(s, round((restOf(s, taken) ?? 0) + amount), taken);

/** Die neue Menge gilt ab jetzt. Der Vorrat wird vorher mit der alten abgerechnet. */
export function withDose(s: Supplement, dose: Supplement['dose'], taken: Intakes): Supplement {
  if (dose.amount === s.dose.amount && dose.unit === s.dose.unit) return s;
  return { ...(s.stock.size && dose.amount !== s.dose.amount ? withRest(s, restOf(s, taken), taken) : s), dose };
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
