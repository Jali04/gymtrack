// Muscle groups and the muscle catalog for the connector.
//
// The data itself lives in js/muscleData.js, the same file the app loads as a
// plain <script>. Importing it here runs it once and leaves the data on
// globalThis, so the app and the connector always share one list.
// The logic below mirrors js/muscles.js and js/muscleCatalog.js (resolution
// order, legacy ids, keyword recognition) and must stay in step with them.

import '../../../js/muscleData.js'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>
type Weights = Record<string, number>

// deno-lint-ignore no-explicit-any
const D: Row = (globalThis as any).DSCPLN_MUSCLE_DATA
if (!D) throw new Error('muscle data failed to load')

export const GROUPS: { id: string; de: string; en: string }[] = D.groups
export const GROUP_IDS: string[] = GROUPS.map((g) => g.id)
const GYM_NAME_FIRST = new Set<string>(D.gymNameFirst)

export const CATALOG = (D.catalog as string[][]).map(([id, group, de, en, la, ...syn]) => ({
  id,
  group,
  name: GYM_NAME_FIRST.has(id) ? en : de,
  name_en: en,
  latin: la,
  also: GYM_NAME_FIRST.has(id) ? [de, ...syn] : syn,
}))
const CATALOG_BY_ID = Object.fromEntries(CATALOG.map((m) => [m.id, m]))

export type CustomMuscle = { id: string; name: string; group: string }

export function customMuscles(settings: Row | null | undefined): CustomMuscle[] {
  const list = settings && Array.isArray(settings.customMuscles) ? settings.customMuscles : []
  return list.filter((m: Row) => m && m.id && m.name && GROUP_IDS.includes(m.group))
}

export function groupOf(id: string, custom: CustomMuscle[]): string | null {
  if (GROUP_IDS.includes(id)) return id
  if (CATALOG_BY_ID[id]) return CATALOG_BY_ID[id].group
  return custom.find((m) => m.id === id)?.group ?? null
}

export function muscleName(id: string, custom: CustomMuscle[]): string {
  const g = GROUPS.find((x) => x.id === id)
  if (g) return g.de
  if (CATALOG_BY_ID[id]) return CATALOG_BY_ID[id].name
  return custom.find((m) => m.id === id)?.name ?? id
}

function normName(s: unknown) {
  return ' ' + String(s ?? '').toLowerCase().replace(/[-_/.,()+]+/g, ' ').replace(/\s+/g, ' ').trim() + ' '
}

function matchKeywords(text: unknown): Weights | null {
  const n = normName(text)
  for (const [keys, muscles] of D.keywords as [string[], Weights][]) {
    if (keys.some((k) => n.includes(k))) return muscles
  }
  return null
}

// What the app guesses without the user's help: name, then category name, then standard category.
export function guessMuscles(name: string, category: string): Weights {
  return matchKeywords(name) ?? matchKeywords(category) ?? D.categoryDefaults[category] ?? {}
}

// Keeps groups and specific muscles, translates the pre-v5.38 group ids, drops unknown ids.
export function normalizeSelection(map: unknown, custom: CustomMuscle[], hint?: Weights): Weights {
  if (!map || typeof map !== 'object') return {}
  const out: Weights = {}
  const put = (id: string, w: number) => {
    if (groupOf(id, custom) && w > 0) out[id] = Math.max(out[id] ?? 0, w)
  }
  for (const [id, raw] of Object.entries(map as Row)) {
    const w = Number(raw) || 0
    let targets: string[] | undefined = D.legacy[id]
    if (!targets) { put(id, w); continue }
    if (id === 'shoulders' && hint) {
      const heads = ['delts_front', 'delts_side', 'delts_rear'].filter((h) => hint[h])
      if (heads.length) targets = heads
    }
    targets.forEach((t) => put(t, w))
  }
  return out
}

export function toGroups(sel: Weights, custom: CustomMuscle[]): Weights {
  const out: Weights = {}
  for (const [id, w] of Object.entries(sel)) {
    const g = groupOf(id, custom)
    if (g) out[g] = Math.max(out[g] ?? 0, w)
  }
  return out
}

// Same order as the app: the exercise's own assignment, then its category's, then the guess.
export function exerciseMuscles(
  ex: { id: string; name: string; category: string },
  exerciseFlags: Row,
  settings: Row,
) {
  const custom = customMuscles(settings)
  const guess = guessMuscles(ex.name, ex.category)
  const own = normalizeSelection(exerciseFlags?.[ex.id]?.muscles, custom, guess)
  if (Object.keys(toGroups(own, custom)).length) return { source: 'exercise', selection: own, custom }
  const cat = normalizeSelection(settings?.categoryMuscles?.[ex.category], custom)
  if (Object.keys(toGroups(cat, custom)).length) return { source: 'category', selection: cat, custom }
  return { source: 'automatic', selection: { ...guess }, custom }
}

// Readable form for Claude: groups and specific muscles, each with its role.
export function describeMuscles(sel: Weights, custom: CustomMuscle[]) {
  const role = (w: number) => (w >= 1 ? 'primary' : 'secondary')
  const groups = toGroups(sel, custom)
  return {
    groups: Object.entries(groups)
      .sort((a, b) => b[1] - a[1])
      .map(([id, w]) => ({ id, name: muscleName(id, custom), role: role(w) })),
    specific: Object.entries(sel)
      .filter(([id]) => !GROUP_IDS.includes(id))
      .map(([id, w]) => ({ id, name: muscleName(id, custom), group: groupOf(id, custom), role: role(w) })),
  }
}

/* Parses { "<id or name>": "primary" | "secondary" } from Claude into stored
   weights. Ids and exact names (German, English, Latin, aliases) are accepted.
   Anything unknown is an error, so a typo never stores a muscle that counts nowhere. */
export function parseMuscleInput(input: unknown, custom: CustomMuscle[]): Weights {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('muscles must be an object like { "chest": "primary", "m_brachialis": "secondary" }')
  }
  const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
  const lookup = new Map<string, string>()
  for (const g of GROUPS) [g.id, g.de, g.en].forEach((n) => lookup.set(norm(n), g.id))
  for (const m of CATALOG) [m.id, m.name, m.name_en, m.latin, ...m.also].forEach((n) => { if (!lookup.has(norm(n))) lookup.set(norm(n), m.id) })
  for (const c of custom) [c.id, c.name].forEach((n) => { if (!lookup.has(norm(n))) lookup.set(norm(n), c.id) })

  const out: Weights = {}
  const unknown: string[] = []
  for (const [ref, roleRaw] of Object.entries(input as Row)) {
    const id = lookup.get(norm(ref))
    if (!id) { unknown.push(ref); continue }
    const r = norm(roleRaw)
    const w = r === 'primary' || r === '1' ? 1 : r === 'secondary' || r === '0.5' ? 0.5 : 0
    if (!w) throw new Error(`Role for "${ref}" must be "primary" or "secondary"`)
    out[id] = Math.max(out[id] ?? 0, w)
  }
  if (unknown.length) throw new Error(`Unknown muscles: ${unknown.join(', ')}. Use list_muscles for valid ids and names.`)
  if (!Object.keys(out).length) throw new Error('muscles must name at least one muscle or group')
  if (Object.keys(out).length > 12) throw new Error('At most 12 muscles per exercise')
  return out
}
