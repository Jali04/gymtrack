// Übungen nach Körperregion, gleich wie getExGroup in js/exerciseTypes.js.
import { exerciseDomain, exerciseType, inArea, isArchived, type Area } from './exercises';
import { detectedMuscles, groupShares, ownMuscles } from './muscles';
import type { Exercise, Library } from './types';

export const REGIONS = [
  { id: 'chest', de: 'Brust', en: 'Chest', groups: ['chest'] },
  { id: 'back', de: 'Rücken', en: 'Back', groups: ['lats', 'upper_back', 'lower_back'] },
  { id: 'legs', de: 'Beine', en: 'Legs', groups: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'] },
  { id: 'shoulders', de: 'Schultern', en: 'Shoulders', groups: ['delts_front', 'delts_side', 'delts_rear'] },
  { id: 'arms', de: 'Arme', en: 'Arms', groups: ['biceps', 'triceps', 'forearms'] },
  { id: 'core', de: 'Core', en: 'Core', groups: ['abs'] },
  { id: 'cardio', de: 'Cardio', en: 'Cardio', groups: [] },
] as const;
export type Region = (typeof REGIONS)[number]['id'];

/** Region des Hauptmuskels. Bei Gleichstand zählt die größere Summe, dann die Reihenfolge oben. */
export function regionOf(lib: Library, ex: Exercise): Region | null {
  if (exerciseType(lib, ex) === 'cardio') return 'cardio';
  const shares = groupShares(lib, ownMuscles(lib, ex) ?? detectedMuscles(lib, ex));
  let found: Region | null = null;
  let most = 0;
  let total = 0;
  for (const { id, groups } of REGIONS) {
    const weights = groups.map((g) => shares[g] ?? 0);
    const max = Math.max(0, ...weights);
    const sum = weights.reduce((a, b) => a + b, 0);
    if (max > most || (max === most && sum > total)) [found, most, total] = [id, max, sum];
  }
  return found;
}

/** Region je Übung und welche es in diesem Bereich überhaupt gibt */
export function regionsIn(lib: Library, area: Area, archived: boolean) {
  const of = new Map(lib.exercises.map((ex) => [ex.id, regionOf(lib, ex)]));
  const present = new Set(lib.exercises
    .filter((ex) => (archived || !isArchived(lib, ex.id)) && inArea(exerciseDomain(lib, ex), area))
    .map((ex) => of.get(ex.id)));
  return { of, options: REGIONS.filter((r) => present.has(r.id)) };
}
