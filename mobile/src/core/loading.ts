// Aufwärmsätze und Hantelscheiben. Gerechnet wird in der angezeigten Einheit,
// weil Scheiben und Stufen in kg und lbs verschieden sind.
import { weightIn, toKg, type Unit } from './format';
import type { Profile, WorkoutSet } from './types';

const WARMUP_STEPS = [
  { share: 0.4, reps: 8 },
  { share: 0.6, reps: 5 },
  { share: 0.8, reps: 3 },
];

/** Steigerung bis kurz vor das Arbeitsgewicht, nie unter `min` (Stange). Leichte Gewichte brauchen nur einen Aufwärmsatz. */
export function warmupSets(topKg: number, unit: Unit, min = 0): WorkoutSet[] {
  const top = weightIn(topKg, unit);
  const step = unit === 'lbs' ? 5 : 2.5;
  const steps = top < (unit === 'lbs' ? 45 : 20) ? [{ share: 0.5, reps: 8 }] : WARMUP_STEPS;
  const weights = new Set<number>();
  const sets: WorkoutSet[] = [];
  for (const { share, reps } of steps) {
    const value = Math.max(min, Math.round((top * share) / step) * step);
    if (value <= 0 || value >= top || weights.has(value)) continue;
    weights.add(value);
    sets.push({ type: 'W', weight: toKg(String(value), unit), reps, rpe: null, done: false });
  }
  return sets;
}

export const BARS: Record<Unit, number[]> = { kg: [20, 15, 10], lbs: [45, 35, 25] };
/** Zur Auswahl für das eigene Studio */
export const ALL_PLATES: Record<Unit, number[]> = { kg: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5], lbs: [45, 35, 25, 10, 5, 2.5, 1.25] };
const PLATES: Record<Unit, number[]> = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lbs: [45, 35, 25, 10, 5, 2.5] };

/** Stange und Scheiben aus der Web-App. Deren kg-Vorgabe gilt nicht für lbs. */
export function equipment(settings: Profile['settings'], unit: Unit): { bar: number; plates: number[] } {
  const same = (settings.unit === 'lbs' ? 'lbs' : 'kg') === unit;
  const plates = (Array.isArray(settings.plates) ? settings.plates : []).map(Number).filter((n) => n > 0).sort((a, b) => b - a);
  const untouched = unit === 'lbs' && plates.join() === PLATES.kg.join();
  const bar = Number(settings.barWeight);
  return {
    bar: same && bar > 0 && !(unit === 'lbs' && bar === BARS.kg[0]) ? bar : BARS[unit][0],
    plates: same && plates.length && !untouched ? plates : PLATES[unit],
  };
}

const MAX_STEPS = 20_000;

/**
 * Scheiben für eine Seite, große zuerst: möglichst genau, dann möglichst wenige.
 * `missing` ist, was am Gesamtgewicht fehlt.
 */
export function platesPerSide(target: number, bar: number, plates: number[]): { plates: number[]; missing: number } | null {
  if (target < bar) return null;
  // In Gramm rechnen, sonst fehlt durch Rundung manchmal eine Scheibe.
  const side = Math.round(((target - bar) / 2) * 1000);
  const sizes = [...new Set(plates.map((x) => Math.round(x * 1000)))].filter((x) => x > 0).sort((a, b) => b - a);
  if (!sizes.length) return { plates: [], missing: (side * 2) / 1000 };
  // Immer die größte zuerst genügt nicht: 8 kg sind mit 5, 2,5 und 2 nur als 2 + 2 + 2 + 2 zu stecken.
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const step = Math.max(sizes.reduce(gcd), Math.ceil(side / MAX_STEPS));
  const steps = Math.floor(side / step);
  // Je Gewicht die wenigsten Scheiben und die größte davon
  const count = [0];
  const largest = [0];
  for (let i = 1; i <= steps; i++) {
    count[i] = Infinity;
    for (const size of sizes) {
      const rest = i - Math.ceil(size / step);
      if (rest >= 0 && count[rest] + 1 < count[i]) [count[i], largest[i]] = [count[rest] + 1, size];
    }
  }
  let at = steps;
  while (count[at] === Infinity) at--;
  const used: number[] = [];
  for (; at > 0; at -= Math.ceil(largest[at] / step)) used.push(largest[at]);
  const missing = side - used.reduce((sum, x) => sum + x, 0);
  return { plates: used.sort((a, b) => b - a).map((x) => x / 1000), missing: (missing * 2) / 1000 };
}
