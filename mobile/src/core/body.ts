// Körpergewicht: Einzelne Tage schwanken um ein bis zwei Kilo. Aussagekräftig ist der Schnitt einer Woche.
import { dayKey, dayTime, shiftDay } from './ease';
import type { Library, Measurement } from './types';

/** Was sich eintragen lässt, in kg */
export const WEIGHT_RANGE = [20, 400] as const;
export const FAT_RANGE = [2, 75] as const;
const WINDOW = 7;
/** So weit liegen die beiden Wochen auseinander, die verglichen werden. */
export const TREND_DAYS = 28;
/** Ein einzelner Tag ist noch kein Schnitt. */
const MIN_DAYS = 2;

/** Neueste zuerst. Zeilen ohne lesbares Datum oder Gewicht bleiben gespeichert und fehlen hier. */
export const measurementsOf = (lib: Library): Measurement[] =>
  (lib.measurements ?? []).filter((m) => m.date > 0 && m.weight > 0).sort((a, b) => b.date - a.date || (b.updated_at ?? 0) - (a.updated_at ?? 0));

export interface WeightPoint {
  day: string;
  time: number;
  /** Schnitt der letzten sieben Tage bis zu diesem */
  average: number;
}

/** Je Tag einer. Mehrere Messungen am selben Tag zählen zusammen einmal. */
export function weightCurve(list: Measurement[]): WeightPoint[] {
  const days = new Map<string, number[]>();
  for (const m of list) days.set(dayKey(m.date), [...(days.get(dayKey(m.date)) ?? []), m.weight]);
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const daily = [...days].map(([day, v]) => ({ day, value: mean(v) })).sort((a, b) => (a.day < b.day ? -1 : 1));
  return daily.map(({ day }, i) => {
    const first = shiftDay(day, 1 - WINDOW);
    let from = i;
    while (from > 0 && daily[from - 1].day >= first) from--;
    return { day, time: dayTime(day), average: mean(daily.slice(from, i + 1).map((d) => d.value)) };
  });
}

/** Wochenschnitt jetzt gegen den vor vier Wochen, in kg. null, solange eine der beiden Wochen zu dünn ist. */
export function weightTrend(list: Measurement[], now: number): number | null {
  const averageUntil = (last: string) => {
    const first = shiftDay(last, 1 - WINDOW);
    const curve = weightCurve(list.filter((m) => dayKey(m.date) >= first && dayKey(m.date) <= last));
    return curve.length < MIN_DAYS ? null : curve[curve.length - 1].average;
  };
  const today = dayKey(now);
  const [then, current] = [averageUntil(shiftDay(today, -TREND_DAYS)), averageUntil(today)];
  return then == null || current == null ? null : current - then;
}

/** Der Tag einer Messung lässt sich ändern. Bleibt er gleich, bleibt auch die Uhrzeit. */
export const measuredAt = (day: string, now: number, before?: number): number =>
  before != null && dayKey(before) === day ? before : day === dayKey(now) ? now : dayTime(day);
