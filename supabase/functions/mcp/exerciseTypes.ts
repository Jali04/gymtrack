// Exercise type, department and body region for the connector.
//
// Since app v5.47 exercises have no category any more: each one has a type
// (strength, cardio, stretch, isometric, time) and muscles. Type and department
// live in profiles.exercise_flags[id].type/.domain. Older data only has the
// former category (exercises.category, profiles.custom_categories); it is
// translated on read, never rewritten.
//
// Mirrors js/db.js (getExType, getExerciseDomain, legacyCategoryType,
// legacyCategoryForType) and js/exerciseTypes.js (EX_GROUPS, getExGroup).
// Keep both in step.

import { exerciseMuscles, groupOf, GROUP_IDS } from './muscles.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

export const EX_TYPES = ['strength', 'cardio', 'stretch', 'isometric', 'time'] as const
export type ExType = typeof EX_TYPES[number]

const LEGACY_CAT_TYPE: Record<string, ExType> = {
  Brust: 'strength', Rücken: 'strength', Schultern: 'strength',
  Arme: 'strength', Beine: 'strength', Core: 'strength',
  Cardio: 'cardio', Dehnen: 'stretch',
}
const LEGACY_MOBILITY_CATEGORIES = ['Dehnen', 'Mobility', 'Stretching']

export function isExType(v: unknown): v is ExType {
  return typeof v === 'string' && (EX_TYPES as readonly string[]).includes(v)
}

export function legacyCategoryType(category: unknown, customCategories: Row | null | undefined): ExType {
  const c = String(category ?? '')
  const own = customCategories?.[c]
  if (isExType(own)) return own
  return LEGACY_CAT_TYPE[c] ?? 'strength'
}

export type ExLike = { id: string; name: string; category?: string | null; domain?: string | null }

export function exType(ex: ExLike, flags: Row, customCategories: Row): ExType {
  const t = flags?.[ex.id]?.type
  return isExType(t) ? t : legacyCategoryType(ex.category, customCategories)
}

export function exDomain(ex: ExLike, flags: Row, customCategories: Row): 'gym' | 'mobility' {
  if (exType(ex, flags, customCategories) === 'stretch') return 'mobility'
  const d = flags?.[ex.id]?.domain
  if (d === 'gym' || d === 'mobility') return d
  return LEGACY_MOBILITY_CATEGORIES.includes(String(ex.category ?? '')) ? 'mobility' : 'gym'
}

// Value for the required exercises.category column so that older app versions
// still derive the same type and department where they can.
export function legacyCategoryForType(type: ExType, domain: string) {
  if (type === 'cardio') return 'Cardio'
  if (type === 'stretch') return 'Dehnen'
  if (domain === 'mobility') return 'Mobility'
  return ''
}

// Department for a new exercise: stretching is always mobility, holds and
// timed exercises may live in either, strength and cardio are gym.
export function domainForNew(type: ExType, wanted: unknown): 'gym' | 'mobility' {
  if (type === 'stretch') return 'mobility'
  if ((type === 'isometric' || type === 'time') && wanted === 'mobility') return 'mobility'
  return 'gym'
}

const REGIONS: { key: string; name: string; muscles?: string[] }[] = [
  { key: 'chest', name: 'Brust', muscles: ['chest'] },
  { key: 'back', name: 'Rücken', muscles: ['lats', 'upper_back', 'lower_back'] },
  { key: 'legs', name: 'Beine', muscles: ['quads', 'hamstrings', 'glutes', 'adductors', 'calves'] },
  { key: 'shoulders', name: 'Schultern', muscles: ['delts_front', 'delts_side', 'delts_rear'] },
  { key: 'arms', name: 'Arme', muscles: ['biceps', 'triceps', 'forearms'] },
  { key: 'core', name: 'Core', muscles: ['abs'] },
  { key: 'cardio', name: 'Cardio' },
  { key: 'mobility', name: 'Mobility' },
  { key: 'other', name: 'Ohne Muskelgruppe' },
]

// Body region the app files the exercise under (region of its main muscle).
export function exRegion(ex: ExLike, flags: Row, settings: Row, customCategories: Row): string {
  const type = exType(ex, flags, customCategories)
  if (type === 'cardio') return 'Cardio'
  const m = exerciseMuscles({ id: ex.id, name: ex.name, category: String(ex.category ?? '') }, flags, settings)
  // Specific muscles count for their group, same as the app.
  const groups: Record<string, number> = {}
  for (const [id, w] of Object.entries(m.selection)) {
    const g = groupOf(id, m.custom)
    if (g && GROUP_IDS.includes(g)) groups[g] = Math.max(groups[g] ?? 0, Number(w) || 0)
  }
  let best: string | null = null, bestMax = 0, bestSum = 0
  for (const r of REGIONS) {
    if (!r.muscles) continue
    let mx = 0, sum = 0
    for (const id of r.muscles) { const w = groups[id] ?? 0; mx = Math.max(mx, w); sum += w }
    if (mx > bestMax || (mx === bestMax && mx > 0 && sum > bestSum)) { best = r.name; bestMax = mx; bestSum = sum }
  }
  if (best) return best
  return type === 'stretch' || exDomain(ex, flags, customCategories) === 'mobility' ? 'Mobility' : 'Ohne Muskelgruppe'
}

