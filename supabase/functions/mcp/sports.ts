// The user's own sports (Lab): field rules, a mirror of mobile/src/core/sports.ts.
// Kept free of imports so that mobile/tests/sports-mcp.test.ts can compare both sides.

export const SPORT_BLOCKS = ['distance', 'rounds', 'counter', 'grade', 'focus'] as const
export type SportBlock = typeof SPORT_BLOCKS[number]
export const SPORT_ICONS = [
  'climbing', 'boxing', 'martial', 'swimming', 'cycling', 'hiking', 'football', 'basketball', 'volleyball',
  'tennis', 'rowing', 'skiing', 'dance', 'yoga', 'other',
] as const
export const MAX_SPORT_NAME = 40
export const MAX_SPORT_BLOCKS = 3
export const MAX_FIELD_NAME = 20
export const MAX_FOCUS = 8
/** Suggestions the user has not looked at yet. More would only bury the Lab. */
export const MAX_DRAFTS = 5

export interface SportFieldRow {
  id: string
  kind: SportBlock
  name?: string
  unit?: 'km' | 'm'
  options?: string[]
}

/** For comparisons: no case, no accents. */
export const foldName = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Line breaks, control and invisible direction characters have no place in a name.
const plain = (v: unknown) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim() : '')

export function sportText(v: unknown, what: string, max: number): string {
  const s = plain(v)
  if (!s) throw new Error(`${what} is required`)
  if (Array.from(s).length > max) throw new Error(`${what} is too long (max ${max} characters)`)
  return s
}

/** What Claude passed, checked and in the order the app shows it. */
export function parseSportFields(input: unknown): SportFieldRow[] {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) throw new Error('fields must be a list')
  if (input.length > MAX_SPORT_BLOCKS) throw new Error(`At most ${MAX_SPORT_BLOCKS} fields. Duration and effort are always logged and must not be listed.`)
  const rows = input.map((raw): SportFieldRow => {
    const f = (raw ?? {}) as Record<string, unknown>
    const kind = f.kind as SportBlock
    if (!SPORT_BLOCKS.includes(kind)) throw new Error(`kind must be one of ${SPORT_BLOCKS.join(', ')}`)
    // As in the app, the id of a new field is its kind.
    const row: SportFieldRow = { id: kind, kind }
    if (kind === 'counter') row.name = sportText(f.name, 'name of the counter', MAX_FIELD_NAME)
    if (kind === 'distance') {
      if (f.unit !== undefined && f.unit !== 'km' && f.unit !== 'm') throw new Error('unit must be km or m')
      row.unit = f.unit === 'm' ? 'm' : 'km'
    }
    if (kind === 'focus') {
      if (!Array.isArray(f.options) || !f.options.length) throw new Error('focus needs options, e.g. ["Technik", "Sparring"]')
      if (f.options.length > MAX_FOCUS) throw new Error(`focus has at most ${MAX_FOCUS} options`)
      // A comma separates the options in the app's form.
      const options = f.options.map((o) => sportText(typeof o === 'string' ? o.replace(/,/g, ' ') : o, 'option', MAX_FIELD_NAME))
      row.options = [...new Map(options.map((o) => [foldName(o), o])).values()]
    }
    return row
  })
  if (new Set(rows.map((r) => r.kind)).size < rows.length) throw new Error('Each kind of field can be used once')
  return rows.sort((a, b) => SPORT_BLOCKS.indexOf(a.kind) - SPORT_BLOCKS.indexOf(b.kind))
}

/** For reading: only what is known, whatever the row holds. */
export function describeSportFields(raw: unknown): Omit<SportFieldRow, 'id'>[] {
  return (Array.isArray(raw) ? raw : []).filter((f) => SPORT_BLOCKS.includes(f?.kind)).map((f) => ({
    kind: f.kind,
    ...(f.kind === 'counter' && { name: plain(f.name) }),
    ...(f.kind === 'distance' && { unit: f.unit === 'm' ? 'm' as const : 'km' as const }),
    ...(f.kind === 'focus' && { options: (Array.isArray(f.options) ? f.options : []).map(plain).filter(Boolean) }),
  }))
}
