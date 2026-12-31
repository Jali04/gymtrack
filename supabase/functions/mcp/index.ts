// DSCPLN MCP server ("Claude Connector").
//
// Users add this function's URL as a custom connector in Claude
// (claude.ai, Desktop or the mobile apps). Claude signs them in through the
// Supabase Auth OAuth 2.1 server, so every request carries the user's own
// access token. All queries run with that token, which means Row Level
// Security limits every tool to the signed-in user's rows.
//
// Transport: MCP "Streamable HTTP", stateless, JSON responses only (no SSE).
// Deploy with: supabase functions deploy mcp --no-verify-jwt
// (the function checks the token itself so it can answer 401 with the
// WWW-Authenticate header that MCP clients need for OAuth discovery).

import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2'
import {
  CATALOG, GROUPS, customMuscles, describeMuscles, exerciseMuscles, parseMuscleInput,
} from './muscles.ts'
import {
  domainForNew, EX_TYPES, exDomain, exRegion, exType, isExType, legacyCategoryForType,
} from './exerciseTypes.ts'
import {
  describeSportFields, foldName, MAX_DRAFTS, MAX_FIELD_NAME, MAX_FOCUS, MAX_SPORT_BLOCKS, MAX_SPORT_NAME, parseSportFields,
  SPORT_BLOCKS, SPORT_ICONS, sportText,
} from './sports.ts'

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '')
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/mcp`
const RESOURCE_METADATA_URL = `${FUNCTION_URL}/.well-known/oauth-protected-resource`

const SUPPORTED_PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const SERVER_INFO = { name: 'dscpln', title: 'DSCPLN', version: '1.0.0' }

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, x-client-info, apikey',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra },
  })
}

function unauthorized(desc: string) {
  return json({ error: 'invalid_token', error_description: desc }, 401, {
    'WWW-Authenticate': `Bearer resource_metadata="${RESOURCE_METADATA_URL}"`,
  })
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DAY = 24 * 60 * 60 * 1000

// Built-in exercises that exist in the app even before they are synced.
const DEFAULT_EXERCISES: Record<string, { name: string; category: string; domain?: string }> = {
  e1: { name: 'Bankdrücken', category: 'Brust' },
  e2: { name: 'Kniebeugen', category: 'Beine' },
  e3: { name: 'Kreuzheben', category: 'Rücken' },
  e4: { name: 'Schulterdrücken', category: 'Schultern' },
  e5: { name: 'Klimmzüge', category: 'Rücken' },
  e6: { name: 'Bizeps Curls', category: 'Arme' },
  e7: { name: 'Trizeps Dips', category: 'Arme' },
  e8: { name: 'Beinpresse', category: 'Beine' },
  e9: { name: 'Laufen', category: 'Cardio' },
  e10: { name: 'Hüftbeuger', category: 'Dehnen' },
}

const SET_TYPES: Record<string, string> = { N: 'normal', W: 'warmup', D: 'dropset', F: 'failure' }

function isoDate(ms: number | null | undefined) {
  if (ms == null) return null
  return new Date(Number(ms)).toISOString().slice(0, 10)
}

function clampInt(v: unknown, def: number, min: number, max: number) {
  if (v === undefined || v === null || v === '') return def
  const n = Number(v)
  if (!Number.isFinite(n)) return def
  return Math.max(min, Math.min(max, Math.round(n)))
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

// Database messages name tables and columns; Claude only needs to know that it failed.
function dbError(error: { code?: string }) {
  console.error('mcp db error', error.code ?? 'unknown')
  return new Error('The database could not be read or written. Try again in a moment.')
}

// Weights are stored in kg; Claude reads and writes them in the user's unit.
const LB_PER_KG = 2.2046226218
type Unit = 'kg' | 'lbs'
const unitOf = (settings: Row | null | undefined): Unit => (settings?.unit === 'lbs' ? 'lbs' : 'kg')
const fromKg = (kg: number, unit: Unit) => (unit === 'lbs' ? Math.round(kg * LB_PER_KG * 10) / 10 : kg)
const toKg = (value: number, unit: Unit) => (unit === 'lbs' ? value / LB_PER_KG : Math.round(value * 100) / 100)

async function loadUnit(sb: SupabaseClient): Promise<Unit> {
  const { data, error } = await sb.from('profiles').select('settings').maybeSingle()
  if (error) throw dbError(error)
  return unitOf(data?.settings)
}

// Epley estimate, only for working sets with weight and reps.
function e1rm(weight: number | null, reps: number | null) {
  if (!weight || !reps || reps <= 0) return null
  if (reps === 1) return weight
  return Math.round(weight * (1 + reps / 30) * 10) / 10
}

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>
type ExTypeName = typeof EX_TYPES[number]
type ExLikeRow = { id: string; name: string; category?: string }
type ExMap = Record<string, { name: string; category: string; domain?: string }>

async function loadExerciseMap(sb: SupabaseClient): Promise<ExMap> {
  const { data, error } = await sb.from('exercises').select('id,name,category,domain')
  if (error) throw dbError(error)
  const map: ExMap = { ...DEFAULT_EXERCISES }
  for (const r of data ?? []) map[r.id] = { name: r.name, category: r.category, domain: r.domain }
  return map
}

// Per-exercise flags (type, department, muscles), the settings (own muscles,
// legacy category muscles) and the legacy category types live on the profile
// row, synced by the app as exercise_flags/settings/custom_categories.
async function loadProfileMaps(sb: SupabaseClient) {
  const { data, error } = await sb.from('profiles').select('exercise_flags,settings,custom_categories').maybeSingle()
  if (error) throw dbError(error)
  return {
    flags: (data?.exercise_flags ?? {}) as Row,
    settings: (data?.settings ?? {}) as Row,
    customCategories: (data?.custom_categories ?? {}) as Row,
  }
}

function exerciseName(e: Row, exMap: ExMap) {
  if (e.isCustom) return e.customName || 'Eigene Übung'
  return exMap[e.exId]?.name ?? e.exId ?? 'Unbekannt'
}

const bodyWeight = (v: unknown, unit: Unit) => {
  const kg = num(v)
  return kg === null ? null : fromKg(kg, unit)
}

// Keeps only sets with a value and only the fields that matter.
function compactSets(sets: Row[] | undefined, unit: Unit) {
  const out: Row[] = []
  for (const s of sets ?? []) {
    const c: Row = {}
    if (s.type && s.type !== 'N') c.type = SET_TYPES[s.type] ?? s.type
    for (const k of ['weight', 'reps', 'rpe', 'secs', 'minutes', 'km']) {
      const v = num(s[k])
      if (v !== null) c[k] = k === 'weight' ? fromKg(v, unit) : v
    }
    if (s.time) c.time = s.time
    if (s.pace) c.pace = s.pace
    const hasData = ['weight', 'reps', 'secs', 'minutes', 'km', 'time'].some((k) => c[k] !== undefined)
    if (!hasData) continue
    if (s.done === false) c.done = false
    out.push(c)
  }
  return out
}

function summarizeWorkout(w: Row, exMap: ExMap, unit: Unit) {
  const durationMin = w.end_time && w.start_time ? Math.round((Number(w.end_time) - Number(w.start_time)) / 60000) : null
  return {
    date: isoDate(w.date ?? w.start_time),
    domain: w.domain,
    template: w.template_name ?? null,
    duration_min: durationMin,
    notes: w.notes || undefined,
    exercises: (Array.isArray(w.exercises) ? w.exercises : []).map((e: Row) => ({
      name: exerciseName(e, exMap),
      sets: compactSets(e.sets, unit),
      notes: e.notes || undefined,
    })),
  }
}

async function timesTaken(sb: SupabaseClient, suppId: string): Promise<number> {
  const { count, error } = await sb.from('supplement_log').select('supp_id', { count: 'exact', head: true }).eq('supp_id', suppId).eq('taken', true)
  if (error) throw dbError(error)
  return count ?? 0
}

// Same as _getSupplyRemaining in js/supplements.js: pack size minus everything taken since the last refill.
// Without a dosage nothing is subtracted; with one that is not a number ("5 g") the rest is unknown.
async function supplyLeft(sb: SupabaseClient, s: Row): Promise<number | undefined> {
  const [supply, dosage] = [num(s.supply), dosageOf(s)]
  if (!supply || supply <= 0) return undefined
  if (!dosage) return String(s.dosage ?? '').trim() ? undefined : supply
  const since = Math.max(0, await timesTaken(sb, s.id) - (num(s.weekdays?.lastRefillTakenCount) ?? 0))
  return Math.max(0, Math.round((supply - since * dosage) * 10_000) / 10_000)
}

const dosageOf = (s: Row) => num(String(s.dosage ?? '').trim().replace(',', '.'))

// The apps store the pack size and count intakes since the last refill. What is left is set by
// moving that starting point, so the pack size stays right for the next refill.
function stockFields(left: number, pack: number | null, dosage: number | null, taken: number) {
  const supply = pack || left || dosage
  if (!supply || (supply !== left && !dosage)) {
    throw new Error('An empty supply needs a numeric dosage. Set the dosage first, or supply to null to stop tracking.')
  }
  return { supply, lastRefillTakenCount: supply === left ? taken : taken - (supply - left) / dosage! }
}

// Optional targets of a template, e.g. { "Bankdrücken": "3 sets × 8-12 reps" }
function targetsByName(t: Row, exMap: ExMap) {
  const out: Record<string, string> = {}
  for (const id of Array.isArray(t.exercise_ids) ? t.exercise_ids : []) {
    const x = t.targets && typeof t.targets === 'object' && Object.hasOwn(t.targets, id) ? t.targets[id] : null
    const [sets, min, max] = [num(x?.sets), num(x?.repsMin), num(x?.repsMax)]
    const reps = min && max && min !== max ? `${min}-${max}` : min ?? max
    const text = [sets && `${sets} sets`, reps && `${reps} reps`].filter(Boolean).join(' × ')
    if (text) out[exMap[id]?.name ?? id] = text
  }
  return Object.keys(out).length ? out : undefined
}

// ---------------------------------------------------------------------------
// Tools (all read-only)
// ---------------------------------------------------------------------------

// Absences (sick, vacation, travel, deload) the user entered in the app calendar.
function recentAbsences(ws: Row | null | undefined) {
  const list = Array.isArray(ws?.absences) ? ws!.absences : []
  const since = isoDate(Date.now() - 120 * DAY)!
  const out = list
    .filter((a: Row) => isDay(a?.from) && lastDay(a) >= since)
    .map((a: Row) => ({ mode: a.mode, from: a.from, to: lastDay(a) === '9999-12-31' ? 'ongoing' : lastDay(a) }))
  return out.length ? out : undefined
}

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v))
// An open deload lasts a week, everything else until it is ended.
const lastDay = (a: Row): string => a.to ?? (a.mode === 'deload' ? isoDate(Date.parse(a.from) + 6 * DAY)! : '9999-12-31')
// The apps enter local days. The time zone is not stored; the app is made for German-speaking countries.
const localToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(Date.now())

// What applies today. The stored mode is only as fresh as the last time an app was opened.
function currentMode(ws: Row | null | undefined): string {
  const list = (Array.isArray(ws?.absences) ? ws!.absences : []).filter((a: Row) => isDay(a?.from))
  if (list.length) {
    const today = localToday()
    return list.filter((a: Row) => a.from <= today && today <= lastDay(a)).sort((a: Row, b: Row) => (a.from < b.from ? 1 : -1))[0]?.mode ?? 'normal'
  }
  // Very old profiles only know the mode of one week.
  const week = Number(ws?.weekKey)
  return ws?.mode && Date.now() >= week && Date.now() < week + 7 * DAY ? ws.mode : 'normal'
}

// Exercises that make sense for a comeback: those in the active program's
// templates and those from the user's most recent gym workouts. For each, the
// last logged working sets (before any comeback started) are returned.
async function comebackBasis(sb: SupabaseClient) {
  const [profile, prog, tpl, wos, exMap] = await Promise.all([
    sb.from('profiles').select('active_program_id,settings').maybeSingle(),
    sb.from('programs').select('id,name,schedule'),
    sb.from('templates').select('id,name,exercise_ids'),
    sb.from('workouts').select('date,start_time,template_name,domain,exercises').neq('domain', 'mobility').order('date', { ascending: false }).limit(12),
    loadExerciseMap(sb),
  ])
  for (const r of [profile, prog, tpl, wos]) if (r.error) throw dbError(r.error)
  const unit = unitOf(profile.data?.settings)
  const active = (prog.data ?? []).find((x: Row) => x.id === profile.data?.active_program_id)
  const tplById: Record<string, Row> = Object.fromEntries((tpl.data ?? []).map((t: Row) => [t.id, t]))
  const programDays: Row[] = []
  const inProgram = new Set<string>()
  if (active) {
    for (const [day, v] of Object.entries(active.schedule ?? {})) {
      const t = typeof v === 'string' ? tplById[v] : null
      if (!t) continue
      const ids = Array.isArray(t.exercise_ids) ? t.exercise_ids : []
      ids.forEach((id: string) => inProgram.add(id))
      programDays.push({ day, template: t.name, exercises: ids.map((id: string) => exMap[id]?.name ?? id) })
    }
  }
  const recent = new Set<string>()
  const last: Record<string, Row> = {}
  const recentWorkouts = (wos.data ?? []).slice(0, 8)
  for (const w of wos.data ?? []) {
    for (const e of Array.isArray(w.exercises) ? w.exercises : []) {
      if (e.isCustom || !e.exId) continue
      if (recentWorkouts.includes(w)) recent.add(e.exId)
      if (!last[e.exId]) {
        const sets = compactSets(e.sets, unit).filter((x) => x.type !== 'warmup')
        if (sets.length) last[e.exId] = { date: isoDate(w.date ?? w.start_time), sets }
      }
    }
  }
  const allowed = new Set<string>([...inProgram, ...recent])
  const exercises = [...allowed].map((id) => ({
    exercise: exMap[id]?.name ?? id,
    id,
    in_active_program: inProgram.has(id),
    trained_recently: recent.has(id),
    last_before_break: last[id] ?? null,
  }))
  return {
    allowed,
    unit,
    result: {
      weight_unit: unit,
      active_program: active ? { name: active.name, days: programDays } : null,
      recent_workouts: recentWorkouts.map((w: Row) => ({ date: isoDate(w.date ?? w.start_time), template: w.template_name ?? null })),
      exercises,
      rule: 'Only these exercises can be used in set_comeback_plan. Prefer the active program; mirror its days with easier targets.',
    },
  }
}

// Tool calls run only with healthConsent === true (fail-closed; set by handler).
type Ctx = { userId: string; healthConsent?: boolean }

// Must match HEALTH_CONSENT_VERSION in js/auth.js. The app syncs nothing
// without this consent; the connector must not hand the (older) cloud data
// to Claude either (Art. 9 GDPR). Raise both together.
export const HEALTH_CONSENT_VERSION = '2026-12-09'

// deno-lint-ignore no-explicit-any
export function hasHealthConsent(meta: any): boolean {
  return !!(meta && meta.consent_health_version === HEALTH_CONSENT_VERSION && meta.age_confirmed_18 === true)
}

const NO_CONSENT_MESSAGE =
  'No consent for storing health data yet. Ask the user to open the DSCPLN app, sign in and accept ' +
  'the consent for cloud sync (Einwilligung), then try again. / Bitte zuerst in der DSCPLN-App der ' +
  'Speicherung der Gesundheitsdaten zustimmen.'
type Tool = {
  name: string
  title: string
  description: string
  inputSchema: Row
  annotations?: Row
  run: (sb: SupabaseClient, args: Row, ctx: Ctx) => Promise<Row>
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
// Creates something new, never touches existing rows.
const WRITE_CREATE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
// Changes one existing row the user named. Nothing is ever deleted.
const WRITE_UPDATE = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }

const readTools: Tool[] = [
  {
    name: 'get_overview',
    title: 'Überblick',
    description:
      'Start here. Overview of the DSCPLN user: units, current week mode (normal, deload, sick, vacation, travel), active training program, days since the last workout, latest body weight and number of logged workouts.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(sb) {
      const [profile, lastWorkout, lastWeight, programs, counts] = await Promise.all([
        sb.from('profiles').select('settings,week_status,active_program_id').maybeSingle(),
        sb.from('workouts').select('date,start_time,template_name,domain').order('date', { ascending: false }).limit(1),
        sb.from('measurements').select('date,weight,bf').order('date', { ascending: false }).limit(1),
        sb.from('programs').select('id,name,schedule'),
        sb.from('workouts').select('id', { count: 'exact', head: true }),
      ])
      for (const r of [profile, lastWorkout, lastWeight, programs, counts]) if (r.error) throw dbError(r.error)
      const p: Row = profile.data ?? {}
      const lw = lastWorkout.data?.[0]
      const active = (programs.data ?? []).find((x: Row) => x.id === p.active_program_id)
      const s: Row = p.settings ?? {}
      const lwDate = lw ? Number(lw.date ?? lw.start_time) : null
      return {
        today: isoDate(Date.now()),
        units: { weight: unitOf(s) },
        week_mode: currentMode(p.week_status),
        active_program: active ? { name: active.name, schedule: active.schedule, note: 'Template ids; names via get_templates_and_programs' } : null,
        last_workout: lw
          ? { date: isoDate(lwDate), template: lw.template_name, domain: lw.domain, days_ago: Math.floor((Date.now() - lwDate!) / DAY) }
          : null,
        total_workouts: counts.count ?? 0,
        latest_body_weight: lastWeight.data?.[0]
          ? { date: isoDate(lastWeight.data[0].date), weight: bodyWeight(lastWeight.data[0].weight, unitOf(s)), body_fat: num(lastWeight.data[0].bf) }
          : null,
        weekly_goal: s.weeklyGoal ?? undefined,
        absences: recentAbsences(p.week_status),
        comeback: p.week_status?.comeback?.status === 'active'
          ? { active: true, sessions: p.week_status.comeback.sessions, started: isoDate(p.week_status.comeback.startedAt), has_plan: !!p.week_status.comeback.plan }
          : undefined,
      }
    },
  },
  {
    name: 'get_workouts',
    title: 'Trainings',
    description:
      'Logged workouts with every exercise and set (weight, reps, RPE; warm-up sets are marked). Newest first. Use days to limit the time range.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 730, default: 30, description: 'How many days back to look.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 20, description: 'Maximum number of workouts.' },
        domain: { type: 'string', enum: ['gym', 'mobility'], description: 'Only gym or only mobility sessions.' },
      },
      additionalProperties: false,
    },
    async run(sb, args) {
      const days = clampInt(args.days, 30, 1, 730)
      const limit = clampInt(args.limit, 20, 1, 100)
      let q = sb.from('workouts').select('*').gte('date', Date.now() - days * DAY).order('date', { ascending: false }).limit(limit)
      if (args.domain) q = q.eq('domain', args.domain)
      const [{ data, error }, exMap, unit] = await Promise.all([q, loadExerciseMap(sb), loadUnit(sb)])
      if (error) throw dbError(error)
      return { days, weight_unit: unit, count: data?.length ?? 0, workouts: (data ?? []).map((w: Row) => summarizeWorkout(w, exMap, unit)) }
    },
  },
  {
    name: 'get_exercise_history',
    title: 'Verlauf einer Übung',
    description:
      'Progress of one exercise across sessions: the sets of each session, the best working set and an estimated 1RM (Epley). Match by name (case-insensitive, partial) or id.',
    inputSchema: {
      type: 'object',
      properties: {
        exercise: { type: 'string', description: 'Exercise name (e.g. "Bankdrücken") or id.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 20, description: 'Maximum number of sessions.' },
      },
      required: ['exercise'],
      additionalProperties: false,
    },
    async run(sb, args) {
      const query = String(args.exercise ?? '').trim().toLowerCase()
      if (!query) throw new Error('exercise is required')
      const limit = clampInt(args.limit, 20, 1, 100)
      const [exMap, unit] = await Promise.all([loadExerciseMap(sb), loadUnit(sb)])
      const exact = Object.entries(exMap)
        .filter(([id, e]) => id.toLowerCase() === query || e.name.toLowerCase() === query)
        .map(([id]) => id)
      const matchIds = exact.length
        ? exact
        : Object.entries(exMap).filter(([, e]) => e.name.toLowerCase().includes(query)).map(([id]) => id)
      const { data, error } = await sb.from('workouts').select('date,start_time,exercises').order('date', { ascending: false }).limit(500)
      if (error) throw dbError(error)
      const sessions: Row[] = []
      for (const w of data ?? []) {
        for (const e of (Array.isArray(w.exercises) ? w.exercises : []) as Row[]) {
          const hit = e.isCustom ? String(e.customName ?? '').toLowerCase().includes(query) : matchIds.includes(e.exId)
          if (!hit) continue
          const sets = compactSets(e.sets, unit)
          if (!sets.length) continue
          let best: Row | null = null
          for (const s of sets) {
            if (s.type === 'warmup') continue
            const est = e1rm(s.weight ?? null, s.reps ?? null)
            if (est !== null && (!best || est > best.est_1rm)) best = { weight: s.weight, reps: s.reps, est_1rm: est }
          }
          sessions.push({ date: isoDate(w.date ?? w.start_time), exercise: exerciseName(e, exMap), best_set: best, sets })
        }
        if (sessions.length >= limit) break
      }
      if (!sessions.length) {
        return { found: false, message: `No logged sets for "${args.exercise}". Use list_exercises to see the exact names.` }
      }
      return { found: true, weight_unit: unit, sessions: sessions.slice(0, limit) }
    },
  },
  {
    name: 'list_exercises',
    title: 'Übungen',
    description:
      "All exercises in the user's library with type (strength, cardio, stretch, isometric, time), " +
      'domain (gym or mobility), body region and muscles.',
    inputSchema: {
      type: 'object',
      properties: { domain: { type: 'string', enum: ['gym', 'mobility'] } },
      additionalProperties: false,
    },
    async run(sb, args) {
      const [exMap, maps] = await Promise.all([loadExerciseMap(sb), loadProfileMaps(sb)])
      const list = Object.entries(exMap)
        .map(([id, e]) => {
          const ex = { id, name: e.name, category: e.category }
          const out: Row = {
            id, name: e.name,
            type: exType(ex, maps.flags, maps.customCategories),
            domain: exDomain(ex, maps.flags, maps.customCategories),
            region: exRegion(ex, maps.flags, maps.settings, maps.customCategories),
          }
          if (out.domain === 'gym') {
            const m = exerciseMuscles({ id, name: e.name, category: e.category }, maps.flags, maps.settings)
            const d = describeMuscles(m.selection, m.custom)
            if (d.groups.length) {
              out.muscles = d.groups.map((g) => `${g.name} (${g.role})`).join(', ')
              if (d.specific.length) out.specific_muscles = d.specific.map((x) => `${x.name} (${x.role})`).join(', ')
              out.muscle_source = m.source
            }
          }
          return out
        })
        .filter((e) => !args.domain || e.domain === args.domain)
      return { count: list.length, exercises: list }
    },
  },
  {
    name: 'list_muscles',
    title: 'Muskeln',
    description:
      'The muscle groups the app tracks (16) and the catalog of specific muscles below them, each assigned to one group, ' +
      "plus the user's own muscles. Use these ids or names with set_exercise_muscles. Optional query filters by name.",
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string', description: 'Part of a name in German, English or Latin.' } },
      additionalProperties: false,
    },
    async run(sb, args) {
      const { settings } = await loadProfileMaps(sb)
      const custom = customMuscles(settings)
      const q = String(args.query ?? '').trim().toLowerCase()
      const hit = (...names: string[]) => !q || names.some((n) => String(n).toLowerCase().includes(q))
      const groupName = (id: string) => GROUPS.find((g) => g.id === id)?.de ?? id
      return {
        counting: 'primary = 1 set, secondary = 0.5 set, warm-up sets never count. Specific muscles count toward their group.',
        groups: GROUPS.filter((g) => hit(g.id, g.de, g.en)).map((g) => ({ id: g.id, name: g.de, name_en: g.en })),
        specific: CATALOG.filter((m) => hit(m.id, m.name, m.name_en, m.latin, ...m.also))
          .map((m) => ({ id: m.id, name: m.name, latin: m.latin, group: groupName(m.group) })),
        own: custom.filter((m) => hit(m.id, m.name)).map((m) => ({ id: m.id, name: m.name, group: groupName(m.group) })),
      }
    },
  },
  {
    name: 'get_comeback_basis',
    title: 'Grundlage für den Wiedereinstieg',
    description:
      "Call this before set_comeback_plan. Returns the user's active program (days, templates, exercises), their most recent gym workouts, " +
      'and for each relevant exercise the last working sets before the break. Only exercises listed here can be used for the warm-up.',
    annotations: READ_ONLY,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(sb) {
      return (await comebackBasis(sb)).result
    },
  },
  {
    name: 'get_templates_and_programs',
    title: 'Vorlagen und Pläne',
    description: 'Workout templates (with their exercises) and training programs (weekday schedule), including which program is active.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(sb) {
      const [tpl, prog, profile, exMap] = await Promise.all([
        // '*': targets and in_order are newer columns, a database without them still answers.
        sb.from('templates').select('*'),
        sb.from('programs').select('*'),
        sb.from('profiles').select('active_program_id').maybeSingle(),
        loadExerciseMap(sb),
      ])
      for (const r of [tpl, prog, profile]) if (r.error) throw dbError(r.error)
      const tplNames: Record<string, string> = {}
      const templates = (tpl.data ?? []).map((t: Row) => {
        tplNames[t.id] = t.name
        return {
          id: t.id,
          name: t.name,
          type: t.type,
          domain: t.domain,
          exercises: (Array.isArray(t.exercise_ids) ? t.exercise_ids : []).map((id: string) => exMap[id]?.name ?? id),
          targets: targetsByName(t, exMap),
        }
      })
      const programs = (prog.data ?? []).map((p: Row) => ({
        id: p.id,
        name: p.name,
        active: p.id === profile.data?.active_program_id,
        order: p.in_order === true ? 'in sequence: the next training is the one after the last trained template (Monday to Sunday), whatever the weekday' : 'by weekday',
        schedule: Object.fromEntries(
          Object.entries(p.schedule ?? {}).map(([day, v]) => [day, typeof v === 'string' ? (tplNames[v] ?? v) : v]),
        ),
      }))
      return { templates, programs }
    },
  },
  {
    name: 'get_body_measurements',
    title: 'Körpergewicht',
    description: 'Body weight and body fat entries, newest first.',
    inputSchema: {
      type: 'object',
      properties: { days: { type: 'integer', minimum: 1, maximum: 1825, default: 180 } },
      additionalProperties: false,
    },
    async run(sb, args) {
      const days = clampInt(args.days, 180, 1, 1825)
      const [{ data, error }, unit] = await Promise.all([
        sb.from('measurements').select('date,weight,bf,note').gte('date', Date.now() - days * DAY).order('date', { ascending: false }),
        loadUnit(sb),
      ])
      if (error) throw dbError(error)
      return {
        days,
        weight_unit: unit,
        entries: (data ?? []).map((m: Row) => ({ date: isoDate(m.date), weight: bodyWeight(m.weight, unit), body_fat: num(m.bf), note: m.note || undefined })),
      }
    },
  },
  {
    name: 'get_supplements',
    title: 'Supplements',
    description: 'Supplement stack (dosage, timing, frequency, remaining supply) and on how many days each was taken recently.',
    inputSchema: {
      type: 'object',
      properties: {
        include_inactive: { type: 'boolean', default: false, description: 'Also list supplements the user has paused.' },
        days: { type: 'integer', minimum: 1, maximum: 90, default: 14, description: 'Days of intake log to summarize.' },
      },
      additionalProperties: false,
    },
    async run(sb, args) {
      const days = clampInt(args.days, 14, 1, 90)
      const since = isoDate(Date.now() - days * DAY)!
      const [supps, log] = await Promise.all([
        sb.from('supplements').select('*'),
        sb.from('supplement_log').select('supp_id,date,taken').gte('date', since),
      ])
      if (supps.error) throw dbError(supps.error)
      if (log.error) throw dbError(log.error)
      const taken: Record<string, number> = {}
      for (const l of log.data ?? []) if (l.taken) taken[l.supp_id] = (taken[l.supp_id] ?? 0) + 1
      const shown = (supps.data ?? []).filter((s: Row) => args.include_inactive === true || s.active !== false)
      const left = await Promise.all(shown.map((s: Row) => supplyLeft(sb, s)))
      const list = shown
        .map((s: Row, i: number) => ({
          id: s.id,
          name: s.name,
          active: s.active !== false,
          dosage: [s.dosage, s.unit].filter(Boolean).join(' ') || undefined,
          form: s.form || undefined,
          time: s.time || undefined,
          frequency: s.frequency || undefined,
          weekdays: s.weekdays || undefined,
          supply_left: left[i],
          days_taken_in_period: taken[s.id] ?? 0,
        }))
      return { period_days: days, supplements: list }
    },
  },
  {
    name: 'get_nutrition',
    title: 'Ernährung',
    description: 'Calorie and macro goals, daily totals of logged food for the last days, and the active meal plan text.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 90, default: 7 },
        include_entries: { type: 'boolean', default: false, description: 'Also return every single logged food.' },
      },
      additionalProperties: false,
    },
    async run(sb, args) {
      const days = clampInt(args.days, 7, 1, 90)
      const since = isoDate(Date.now() - (days - 1) * DAY)!
      const [goals, logs, plans] = await Promise.all([
        sb.from('nutrition_goals').select('calories,protein,carbs,fat').maybeSingle(),
        sb.from('nutrition_logs').select('date,time_of_day,name,calories,protein,carbs,fat,grams').gte('date', since).order('date', { ascending: false }),
        sb.from('meal_plans').select('name,content,active'),
      ])
      for (const r of [goals, logs, plans]) if (r.error) throw dbError(r.error)
      const totals: Record<string, Row> = {}
      for (const l of (logs.data ?? []) as Row[]) {
        const t = (totals[l.date] ??= { date: l.date, calories: 0, protein: 0, carbs: 0, fat: 0 })
        for (const k of ['calories', 'protein', 'carbs', 'fat']) t[k] = Math.round((t[k] + (num(l[k]) ?? 0)) * 10) / 10
      }
      const active = (plans.data ?? []).find((p: Row) => p.active)
      return {
        goals: goals.data ?? null,
        daily_totals: Object.values(totals),
        entries: args.include_entries === true ? logs.data : undefined,
        active_meal_plan: active ? { name: active.name, content: active.content } : null,
      }
    },
  },
  {
    name: 'list_sports',
    title: 'Eigene Sportarten',
    description:
      "The user's own sports from the Lab of the DSCPLN iPhone app (e.g. climbing, boxing) and which fields each one logs besides duration and effort. " +
      'status draft = suggested by you, not accepted by the user yet. Logged sessions are ordinary workouts in get_workouts, with name and duration only.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(sb) {
      const rows = await loadRows(sb, 'sports', 'id,name,icon,domain,fields,draft,archived')
      return {
        count: rows.length,
        sports: rows.map((r) => ({
          id: r.id, name: r.name, icon: r.icon, counts_as: r.domain === 'mobility' ? 'mobility' : 'training',
          status: r.draft ? 'draft' : r.archived ? 'archived' : 'active', fields: describeSportFields(r.fields),
        })),
      }
    },
  },
]

// ---------------------------------------------------------------------------
// Write tools: create and change, never delete.
//
// Rows are written in exactly the shape the app's sync expects (see
// js/sync.js SYNC_MAPPINGS) with updated_at = now, so the app adopts them on
// its next sync: new rows are pulled in, newer rows win over older local ones.
// ---------------------------------------------------------------------------

const DAY_INDEX: Record<string, number> = {
  sunday: 0, sun: 0, sonntag: 0, so: 0,
  monday: 1, mon: 1, montag: 1, mo: 1,
  tuesday: 2, tue: 2, dienstag: 2, di: 2,
  wednesday: 3, wed: 3, mittwoch: 3, mi: 3,
  thursday: 4, thu: 4, donnerstag: 4, do: 4,
  friday: 5, fri: 5, freitag: 5, fr: 5,
  saturday: 6, sat: 6, samstag: 6, sa: 6,
}
const SUPP_TIMES = ['morgens', 'mittags', 'abends', 'vor_training', 'nach_training', 'egal']
const SUPP_FORMS = ['capsule', 'powder', 'liquid', 'tablet']
const MAX_NAME = 100

// Same id style as the app's uid(): base36 time + random.
function newId(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
}

function cleanName(v: unknown, what: string) {
  const s = String(v ?? '').trim()
  if (!s) throw new Error(`${what} is required`)
  if (s.length > MAX_NAME) throw new Error(`${what} is too long (max ${MAX_NAME} characters)`)
  return s
}

async function loadRows(sb: SupabaseClient, table: string, cols: string) {
  const { data, error } = await sb.from(table).select(cols)
  if (error) throw dbError(error)
  return (data ?? []) as Row[]
}

// Finds exactly one row by id or by name (case-insensitive). Ambiguity is an error.
function findOne(rows: Row[], ref: unknown, what: string): Row {
  const q = String(ref ?? '').trim().toLowerCase()
  if (!q) throw new Error(`${what} is required`)
  const byId = rows.find((r) => String(r.id).toLowerCase() === q)
  if (byId) return byId
  const byName = rows.filter((r) => String(r.name ?? '').trim().toLowerCase() === q)
  if (byName.length === 1) return byName[0]
  if (byName.length > 1) throw new Error(`Several ${what}s are called "${ref}". Use the id instead.`)
  const names = rows.map((r) => r.name).filter(Boolean).slice(0, 40).join(', ')
  throw new Error(`No ${what} "${ref}" found. Existing: ${names || 'none'}`)
}

async function insertRow(sb: SupabaseClient, table: string, row: Row, ctx: Ctx) {
  const { error } = await sb.from(table).insert({ ...row, user_id: ctx.userId })
  if (error) throw dbError(error)
}

// The apps sync by updated_at: a change must always be newer than what it replaces.
const nextStamp = (row: Row) => Math.max(Date.now(), (Number(row.updated_at) || 0) + 1)

// Writes only if the row is still the one that was read. false = changed in the meantime.
async function writeIfUnchanged(sb: SupabaseClient, table: string, row: Row, patch: Row): Promise<boolean> {
  const q = sb.from(table).update({ ...patch, updated_at: nextStamp(row) }).eq('id', row.id)
  const { data, error } = await (row.updated_at == null ? q.is('updated_at', null) : q.eq('updated_at', row.updated_at)).select('id')
  if (error) throw dbError(error)
  return !!data?.length
}

async function updateRow(sb: SupabaseClient, table: string, row: Row, patch: Row) {
  if (!await writeIfUnchanged(sb, table, row, patch)) {
    throw new Error('This was changed in the app in the meantime. Read it again, then retry.')
  }
}

// Changes one profile column based on its current value and tries again if the app wrote in between.
async function updateProfile(sb: SupabaseClient, ctx: Ctx, column: 'exercise_flags' | 'week_status', change: (value: Row | null) => Row) {
  // Several tool calls at once all want this one row.
  for (let i = 0; i < 15; i++) {
    if (i) await new Promise((done) => setTimeout(done, Math.random() * 40 * Math.min(i, 6)))
    const { data, error } = await sb.from('profiles').select(`id,updated_at,${column}`).eq('id', ctx.userId).maybeSingle()
    if (error) throw dbError(error)
    if (!data) throw new Error('No profile yet. Open the app once while signed in, then try again.')
    const row = data as Row
    if (await writeIfUnchanged(sb, 'profiles', row, { [column]: change(row[column]) })) return
  }
  throw new Error('The profile is being changed right now. Try again in a moment.')
}

function parseType(v: unknown): ExTypeName {
  if (v === undefined || v === null || v === '') return 'strength'
  if (!isExType(v)) throw new Error(`type must be one of ${EX_TYPES.join(', ')}`)
  return v
}

/* Creates one exercise in the shape the app expects: the row (category only
   filled for older app versions) plus type, department and muscles in
   profiles.exercise_flags. Muscles are validated before anything is written. */
async function createExerciseRow(
  sb: SupabaseClient, ctx: Ctx, name: string, input: Row, settings: Row | null,
) {
  const type = parseType(input.type)
  const domain = domainForNew(type, input.domain)
  const muscles = input.muscles !== undefined ? parseMuscleInput(input.muscles, customMuscles(settings)) : null
  // The flags live on the profile: without one, nothing is written at all.
  const { data: prof, error: profErr } = await sb.from('profiles').select('id').eq('id', ctx.userId).maybeSingle()
  if (profErr) throw dbError(profErr)
  if (!prof) throw new Error('No profile yet. Open the app once while signed in, then try again.')
  const row = {
    id: newId(), name, category: legacyCategoryForType(type, domain),
    notes: input.notes ? String(input.notes).slice(0, 500) : null, domain, updated_at: Date.now(),
  }
  // Flags first: if the exercise then fails, a retry starts clean. The other way round it would exist without its type.
  await writeExerciseFlags(sb, ctx, row.id, { type, domain, ...(muscles ? { muscles } : {}) })
  await insertRow(sb, 'exercises', row, ctx)
  return { row, type, domain, muscles }
}

// Limits of the target steppers in the app (mobile/src/core/targets.ts).
const MAX_TARGET_SETS = 10
const MAX_TARGET_REPS = 50

// Target of one list entry. undefined = not mentioned, null = remove it.
function parseTarget(item: Row, name: string, type: ExTypeName) {
  const whole = (key: string, max: number): number | null | undefined => {
    const v = item[key]
    if (v === undefined || v === null) return v
    const n = typeof v === 'number' || typeof v === 'string' ? num(v) : null
    if (n === null || !Number.isInteger(n) || n < 1 || n > max) throw new Error(`${key} of "${name}" must be a whole number from 1 to ${max}`)
    return n
  }
  if (item.reps !== undefined) throw new Error(`Give the reps of "${name}" as reps_min and reps_max`)
  const sets = whole('sets', MAX_TARGET_SETS)
  const min = whole('reps_min', MAX_TARGET_REPS)
  const max = whole('reps_max', MAX_TARGET_REPS)
  if ((min || max) && type !== 'strength') throw new Error(`"${name}" is a ${type} exercise: it can have sets, but no reps. Seconds, minutes and distances cannot be stored as a target.`)
  if (min && max && min > max) throw new Error(`reps_min of "${name}" is larger than reps_max`)
  return { sets, repsMin: min, repsMax: max }
}
type TargetInput = ReturnType<typeof parseTarget>

// Targets for the new exercise list: what is not mentioned stays, exercises that left the list lose theirs.
function mergeTargets(ids: string[], given: Record<string, TargetInput>, before: unknown): Row | null {
  const old = before && typeof before === 'object' ? before as Row : {}
  const out: Row = {}
  for (const id of ids) {
    const t: Row = Object.hasOwn(old, id) && old[id] && typeof old[id] === 'object' ? { ...old[id] } : {}
    const { sets, repsMin, repsMax } = given[id] ?? {}
    if (sets === null) delete t.sets
    else if (sets) t.sets = sets
    if (repsMin || repsMax) {
      // One end alone moves only that end. Without a fitting other end it is a fixed number.
      const min = repsMin ?? (repsMin === null ? null : num(t.repsMin)) ?? repsMax!
      const max = repsMax ?? (repsMax === null ? null : num(t.repsMax)) ?? repsMin!
      t.repsMin = repsMin ?? Math.min(min, max)
      t.repsMax = repsMax ?? Math.max(min, max)
    } else if (repsMin === null || repsMax === null) {
      delete t.repsMin
      delete t.repsMax
    }
    if (Object.keys(t).length) out[id] = t
  }
  return Object.keys(out).length ? out : null
}

// Resolves exercise references for a template. Unknown names are created only
// when given as an object with a type, so typos do not silently create exercises.
// Of several exercises with the same name, the one already in the template (current) is meant.
async function resolveExercises(sb: SupabaseClient, list: unknown, ctx: Ctx, current: string[] = []) {
  if (!Array.isArray(list) || !list.length) throw new Error('exercises must be a non-empty list')
  if (list.length > 30) throw new Error('A template can have at most 30 exercises')
  const [rows, maps] = await Promise.all([loadRows(sb, 'exercises', 'id,name,category,domain'), loadProfileMaps(sb)])
  const known: Row[] = [
    ...Object.entries(DEFAULT_EXERCISES)
      .filter(([id]) => !rows.some((r) => r.id === id))
      .map(([id, e]) => ({ id, name: e.name, category: e.category })),
    ...rows,
  ].map((r) => ({
    ...r,
    domain: exDomain(r as ExLikeRow, maps.flags, maps.customCategories),
    type: exType(r as ExLikeRow, maps.flags, maps.customCategories),
  }))
  // First pass: resolve and validate everything, so a bad entry creates nothing.
  const plan: ({ id: string } | { name: string; input: Row })[] = []
  const unknown: string[] = []
  // By id, for new exercises by lower-case name until they have one.
  const wanted = new Map<string, TargetInput>()
  const want = (key: string, obj: Row | null, name: string, type: ExTypeName) => {
    if (!obj) return
    const target = parseTarget(obj, name, type)
    if (Object.values(target).every((v) => v === undefined)) return
    const other = wanted.get(key)
    if (other && JSON.stringify(other) !== JSON.stringify(target)) {
      throw new Error(`"${name}" is listed twice with different sets or reps. A template keeps one target per exercise.`)
    }
    wanted.set(key, target)
  }
  for (const item of list as unknown[]) {
    const obj = typeof item === 'object' && item ? (item as Row) : null
    const ref = typeof item === 'string' ? item : obj?.name ?? obj?.id
    const q = String(ref ?? '').trim().toLowerCase()
    if (!q) continue
    const named = known.filter((r) => String(r.name).trim().toLowerCase() === q)
    const hit = known.find((r) => String(r.id).toLowerCase() === q) ?? named.find((r) => current.includes(r.id)) ?? named[0]
    if (hit) {
      want(hit.id, obj, hit.name, hit.type)
      plan.push({ id: hit.id })
      continue
    }
    if (!obj || obj.type === undefined) { unknown.push(String(ref)); continue }
    const name = cleanName(ref, 'exercise name')
    want(`new:${name.toLowerCase()}`, obj, name, parseType(obj.type))
    if (obj.muscles !== undefined) parseMuscleInput(obj.muscles, customMuscles(maps.settings))
    if (plan.some((p) => 'name' in p && p.name.toLowerCase() === name.toLowerCase())) continue
    plan.push({ name, input: obj })
  }
  if (unknown.length) {
    throw new Error(
      `Unknown exercises: ${unknown.join(', ')}. Use exact names from list_exercises, or pass ` +
        `{ "name": ..., "type": ... } to create a new one (types: ${EX_TYPES.join(', ')}).`,
    )
  }
  const ids: string[] = []
  const created: string[] = []
  const targets: Record<string, TargetInput> = {}
  for (const p of plan) {
    const target = wanted.get('id' in p ? p.id : `new:${p.name.toLowerCase()}`)
    if ('id' in p) {
      ids.push(p.id)
      if (target) targets[p.id] = target
      continue
    }
    const { row } = await createExerciseRow(sb, ctx, p.name, p.input, maps.settings)
    known.push(row)
    ids.push(row.id)
    if (target) targets[row.id] = target
    created.push(p.name)
  }
  const domains = new Set(ids.map((id) => known.find((r) => r.id === id)?.domain ?? 'gym'))
  const domain = domains.size > 1 ? 'mixed' : ([...domains][0] ?? 'gym')
  const names: ExMap = Object.fromEntries(known.map((r) => [r.id, { name: r.name, category: r.category }]))
  return { ids, created, domain, targets, names }
}

async function resolveSchedule(sb: SupabaseClient, schedule: unknown, base: Row = {}) {
  if (!schedule || typeof schedule !== 'object' || Array.isArray(schedule)) {
    throw new Error('schedule must be an object like { "monday": "Push", "wednesday": "Pull" }')
  }
  const templates = await loadRows(sb, 'templates', 'id,name')
  const out: Row = { ...base }
  for (const [dayRaw, tplRef] of Object.entries(schedule as Row)) {
    const key = String(dayRaw).trim().toLowerCase()
    const idx = /^[0-6]$/.test(key) ? Number(key) : DAY_INDEX[key]
    if (idx === undefined) throw new Error(`Unknown day "${dayRaw}". Use monday … sunday.`)
    if (tplRef === null || tplRef === '' || String(tplRef).toLowerCase() === 'rest') {
      delete out[String(idx)]
      continue
    }
    out[String(idx)] = findOne(templates, tplRef, 'template').id
  }
  return out
}

function suppFields(args: Row, current: Row = {}) {
  const patch: Row = {}
  const meta: Row = Array.isArray(current.weekdays)
    ? { days: current.weekdays } // legacy rows stored the weekday list directly
    : { ...(current.weekdays && typeof current.weekdays === 'object' ? current.weekdays : {}) }
  if (args.name !== undefined) patch.name = cleanName(args.name, 'name')
  if (args.dosage !== undefined) patch.dosage = args.dosage === null ? null : String(args.dosage).trim().slice(0, 30).replace(/^(\d+),(\d+)$/, '$1.$2')
  if (args.unit !== undefined) patch.unit = args.unit === null ? null : String(args.unit).slice(0, 30)
  if (args.form !== undefined) {
    if (args.form !== null && !SUPP_FORMS.includes(args.form)) throw new Error(`form must be one of ${SUPP_FORMS.join(', ')}`)
    patch.form = args.form
  }
  if (args.time_of_day !== undefined) {
    if (args.time_of_day !== null && !SUPP_TIMES.includes(args.time_of_day)) throw new Error(`time_of_day must be one of ${SUPP_TIMES.join(', ')}`)
    patch.time = args.time_of_day
  }
  if (args.supply !== undefined) {
    const n = num(args.supply)
    if (n !== null && n < 0) throw new Error('supply must not be negative')
    patch.supply = n
  }
  if (args.notes !== undefined) meta.notes = args.notes === null ? null : String(args.notes).slice(0, 500)
  if (args.frequency !== undefined) {
    const f = args.frequency
    if (!['daily', 'weekdays', 'every_x_days'].includes(f)) throw new Error('frequency must be daily, weekdays or every_x_days')
    patch.frequency = f
    if (f === 'weekdays') {
      const days = Array.isArray(args.weekdays) ? args.weekdays : []
      const idx = days.map((d: unknown) => {
        const k = String(d).trim().toLowerCase()
        return /^[0-6]$/.test(k) ? Number(k) : DAY_INDEX[k]
      })
      if (!idx.length || idx.some((i: unknown) => i === undefined)) throw new Error('weekdays needs a list like ["monday", "thursday"]')
      meta.days = [...new Set(idx)].sort()
    }
    if (f === 'every_x_days') {
      const n = clampInt(args.every_x_days, 2, 2, 30)
      meta.frequencyValue = n
    }
  }
  return { patch, meta }
}

// Merges a patch into one exercise's entry in profiles.exercise_flags. Other
// exercises' flags and every other flag of this exercise stay as they are.
// updated_at is bumped so the app pulls the change on its next sync.
async function writeExerciseFlags(sb: SupabaseClient, ctx: Ctx, exId: string, patch: Row) {
  await updateProfile(sb, ctx, 'exercise_flags', (flags) => ({ ...flags, [exId]: { ...flags?.[exId], ...patch } }))
}

const MUSCLES_PARAM = {
  type: 'object',
  description:
    'Muscle assignment, e.g. { "chest": "primary", "triceps": "secondary", "m_pec_upper": "primary" }. ' +
    'Keys are ids or names from list_muscles, values "primary" (counts 1 set) or "secondary" (counts 0.5).',
  additionalProperties: { type: 'string', enum: ['primary', 'secondary'] },
}

// One exercise inside a template list: its target, and for a missing exercise the type and muscles to create it with.
const TEMPLATE_ITEM = {
  type: 'object',
  properties: {
    name: { type: 'string', maxLength: MAX_NAME, description: 'Exact name or id from list_exercises, or the name of a new exercise' },
    sets: { type: ['integer', 'null'], minimum: 1, maximum: MAX_TARGET_SETS, description: 'Target: working sets, without warm-up sets. One-sided exercises: one set = both sides done.' },
    reps_min: { type: ['integer', 'null'], minimum: 1, maximum: MAX_TARGET_REPS, description: 'Target reps per set, lower end; one-sided exercises: reps per side. Only for exercises of type strength.' },
    reps_max: { type: ['integer', 'null'], minimum: 1, maximum: MAX_TARGET_REPS, description: 'Upper end; same as reps_min for a fixed number' },
    type: { type: 'string', enum: [...EX_TYPES], description: 'Only to create a missing exercise' },
    domain: { type: 'string', enum: ['gym', 'mobility'] },
    muscles: MUSCLES_PARAM,
  },
  required: ['name'],
  additionalProperties: false,
}

const writeTools: Tool[] = [
  {
    name: 'create_exercise',
    title: 'Übung anlegen',
    description:
      "Adds a new exercise to the user's library. An exercise has a type (decides the set fields) and muscles " +
      '(decide where it is listed and what it counts for); there are no categories. ' +
      'If an exercise with the same name already exists, it is returned instead of creating a duplicate.',
    annotations: WRITE_CREATE,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: MAX_NAME },
        type: {
          type: 'string', enum: [...EX_TYPES], default: 'strength',
          description: 'strength = weight × reps, cardio = km & time, stretch = minutes, isometric = load & hold seconds, time = duration only.',
        },
        domain: {
          type: 'string', enum: ['gym', 'mobility'],
          description: 'Department. stretch is always mobility; isometric/time may be either; default gym.',
        },
        notes: { type: 'string', maxLength: 500 },
        muscles: { ...MUSCLES_PARAM, description: MUSCLES_PARAM.description + ' Optional: without it the app recognises the muscles from the name.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      const name = cleanName(args.name, 'name')
      const [rows, maps] = await Promise.all([loadRows(sb, 'exercises', 'id,name,category'), loadProfileMaps(sb)])
      const all = [...rows, ...Object.entries(DEFAULT_EXERCISES).map(([id, e]) => ({ id, ...e }))]
      const existing = all.find((r) => String(r.name).trim().toLowerCase() === name.toLowerCase())
      if (existing) {
        const ex = { id: existing.id, name: existing.name, category: existing.category }
        return {
          created: false, message: 'Exercise already exists',
          exercise: { id: ex.id, name: ex.name, type: exType(ex, maps.flags, maps.customCategories), domain: exDomain(ex, maps.flags, maps.customCategories) },
        }
      }
      const { row, type, domain, muscles } = await createExerciseRow(sb, ctx, name, args, maps.settings)
      return {
        created: true,
        exercise: { id: row.id, name, type, domain, ...(muscles ? { muscles: describeMuscles(muscles, customMuscles(maps.settings)) } : {}) },
      }
    },
  },
  {
    name: 'set_exercise_muscles',
    title: 'Muskeln einer Übung setzen',
    description:
      "Sets which muscles an exercise trains, replacing that exercise's previous assignment (the logged sets are not touched). " +
      'Use list_exercises to see the current assignment and list_muscles for valid muscles.',
    annotations: WRITE_UPDATE,
    inputSchema: {
      type: 'object',
      properties: {
        exercise: { type: 'string', description: 'Exercise id or exact name from list_exercises.' },
        muscles: MUSCLES_PARAM,
      },
      required: ['exercise', 'muscles'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      const rows = await loadRows(sb, 'exercises', 'id,name,category')
      const all = [...rows, ...Object.entries(DEFAULT_EXERCISES).filter(([id]) => !rows.some((r) => r.id === id)).map(([id, e]) => ({ id, ...e }))]
      const ex = findOne(all, args.exercise, 'exercise')
      const { flags, settings } = await loadProfileMaps(sb)
      const custom = customMuscles(settings)
      const muscles = parseMuscleInput(args.muscles, custom)
      const before = exerciseMuscles({ id: ex.id, name: ex.name, category: ex.category }, flags, settings)
      await writeExerciseFlags(sb, ctx, ex.id, { muscles })
      return {
        updated: true,
        exercise: { id: ex.id, name: ex.name },
        before: { source: before.source, ...describeMuscles(before.selection, custom) },
        after: describeMuscles(muscles, custom),
        note: 'The app shows the change after its next sync.',
      }
    },
  },
  {
    name: 'create_template',
    title: 'Vorlage anlegen',
    description:
      'Creates a new workout template (a single training day). exercises is a list of exercises from list_exercises, each with its target: ' +
      '{ "name": "Bankdrücken", "sets": 3, "reps_min": 8, "reps_max": 12 }. Always include the planned sets, and for strength exercises also the reps, otherwise the user only sees a bare list. ' +
      'Other types (isometric, stretch, time, cardio) take sets only: never enter seconds or minutes as reps. ' +
      'The app takes the weight from the last workout, so weights are not stored; tell the user in the chat about starting weights, hold times and durations. Targets are shown in the phone app, not in the web app. ' +
      'To create a missing exercise on the fly add "type" and "muscles" to it. Fails if a template with that name exists (use update_template).',
    annotations: WRITE_CREATE,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: MAX_NAME },
        exercises: {
          type: 'array',
          maxItems: 30,
          items: {
            anyOf: [
              { type: 'string' },
              TEMPLATE_ITEM,
            ],
          },
        },
        type: { type: 'string', enum: ['training', 'rest'], default: 'training', description: 'rest = active rest day' },
      },
      required: ['name', 'exercises'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      const name = cleanName(args.name, 'name')
      const existing = await loadRows(sb, 'templates', 'id,name')
      if (existing.some((t) => String(t.name).trim().toLowerCase() === name.toLowerCase())) {
        throw new Error(`A template "${name}" already exists. Use update_template to change it.`)
      }
      const { ids, created, domain, targets, names } = await resolveExercises(sb, args.exercises, ctx)
      const row = { id: newId(), name, type: args.type === 'rest' ? 'rest' : 'training', exercise_ids: ids, targets: mergeTargets(ids, targets, null), domain, updated_at: Date.now() }
      await insertRow(sb, 'templates', row, ctx)
      return { created: true, template: { id: row.id, name, exercises: ids.length, targets: targetsByName(row, names) }, new_exercises: created }
    },
  },
  {
    name: 'update_template',
    title: 'Vorlage ändern',
    description:
      'Changes an existing workout template, found by name or id. Only the fields you pass change. ' +
      'exercises replaces the whole exercise list of this template, so pass every exercise that should stay, in order; past workouts are not affected. ' +
      'Set targets there with { "name": ..., "sets": 3, "reps_min": 8, "reps_max": 12 }. Targets you do not mention stay, null removes them.',
    annotations: WRITE_UPDATE,
    inputSchema: {
      type: 'object',
      properties: {
        template: { type: 'string', description: 'Current name or id' },
        new_name: { type: 'string', maxLength: MAX_NAME },
        exercises: {
          type: 'array',
          maxItems: 30,
          items: {
            anyOf: [
              { type: 'string' },
              TEMPLATE_ITEM,
            ],
          },
        },
        type: { type: 'string', enum: ['training', 'rest'] },
      },
      required: ['template'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      const rows = await loadRows(sb, 'templates', 'id,name,type,exercise_ids,targets,domain,updated_at')
      const tpl = findOne(rows, args.template, 'template')
      const patch: Row = {}
      let created: string[] = []
      let targets: Record<string, string> | undefined
      if (args.new_name !== undefined) {
        const n = cleanName(args.new_name, 'new_name')
        if (rows.some((t) => t.id !== tpl.id && String(t.name).trim().toLowerCase() === n.toLowerCase())) {
          throw new Error(`Another template is already called "${n}".`)
        }
        patch.name = n
      }
      if (args.type !== undefined) patch.type = args.type === 'rest' ? 'rest' : 'training'
      if (args.exercises !== undefined) {
        const r = await resolveExercises(sb, args.exercises, ctx, Array.isArray(tpl.exercise_ids) ? tpl.exercise_ids : [])
        patch.exercise_ids = r.ids
        patch.targets = mergeTargets(r.ids, r.targets, tpl.targets)
        patch.domain = r.domain
        targets = targetsByName(patch, r.names)
        created = r.created
      }
      if (!Object.keys(patch).length) throw new Error('Nothing to change')
      await updateRow(sb, 'templates', tpl, patch)
      return { updated: true, template: { id: tpl.id, name: patch.name ?? tpl.name, targets }, changed: Object.keys(patch), new_exercises: created }
    },
  },
  {
    name: 'create_program',
    title: 'Trainingsplan anlegen',
    description:
      'Creates a weekly training program: which template is trained on which weekday. Days not listed are rest days. ' +
      'Templates must exist (create them first with create_template). The user activates the program in the app.',
    annotations: WRITE_CREATE,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: MAX_NAME },
        schedule: {
          type: 'object',
          description: 'Weekday → template name, e.g. { "monday": "Push", "wednesday": "Pull", "friday": "Legs" }',
          additionalProperties: { type: 'string' },
        },
      },
      required: ['name', 'schedule'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      const name = cleanName(args.name, 'name')
      const existing = await loadRows(sb, 'programs', 'id,name')
      if (existing.some((p) => String(p.name).trim().toLowerCase() === name.toLowerCase())) {
        throw new Error(`A program "${name}" already exists. Use update_program to change it.`)
      }
      const schedule = await resolveSchedule(sb, args.schedule)
      if (!Object.keys(schedule).length) throw new Error('schedule needs at least one training day')
      const row = { id: newId(), name, schedule, updated_at: Date.now() }
      await insertRow(sb, 'programs', row, ctx)
      return { created: true, program: { id: row.id, name, training_days: Object.keys(schedule).length }, note: 'The user can activate it in the app under Programs.' }
    },
  },
  {
    name: 'update_program',
    title: 'Trainingsplan ändern',
    description:
      'Changes an existing training program, found by name or id. schedule only changes the days you list; ' +
      'set a day to "rest" to make it a rest day.',
    annotations: WRITE_UPDATE,
    inputSchema: {
      type: 'object',
      properties: {
        program: { type: 'string', description: 'Current name or id' },
        new_name: { type: 'string', maxLength: MAX_NAME },
        schedule: { type: 'object', additionalProperties: { type: ['string', 'null'] } },
      },
      required: ['program'],
      additionalProperties: false,
    },
    async run(sb, args) {
      const rows = await loadRows(sb, 'programs', 'id,name,schedule,updated_at')
      const prog = findOne(rows, args.program, 'program')
      const patch: Row = {}
      if (args.new_name !== undefined) {
        const n = cleanName(args.new_name, 'new_name')
        if (rows.some((p) => p.id !== prog.id && String(p.name).trim().toLowerCase() === n.toLowerCase())) {
          throw new Error(`Another program is already called "${n}".`)
        }
        patch.name = n
      }
      if (args.schedule !== undefined) patch.schedule = await resolveSchedule(sb, args.schedule, prog.schedule ?? {})
      if (!Object.keys(patch).length) throw new Error('Nothing to change')
      await updateRow(sb, 'programs', prog, patch)
      return { updated: true, program: { id: prog.id, name: patch.name ?? prog.name }, changed: Object.keys(patch) }
    },
  },
  {
    name: 'set_comeback_plan',
    title: 'Wiedereinstieg anlegen',
    description:
      'After a break (illness, vacation, long pause): saves a TEMPORARY warm-up for the app. You decide whether one warm-up unit is enough ' +
      'or a short plan of several units is better (1 to 6 units), and for how many days it stays (valid_days). ' +
      'Each unit lists exercises with easier targets (sets × reps × weight). The app shows the units on the start page, starts them with one tap ' +
      'and fills in the targets; after the last unit or after valid_days the warm-up is removed automatically (the training log stays). ' +
      'Call get_comeback_basis first: build the units from the active program and the most recent workouts listed there, based on the last sets ' +
      'before the break. Other exercises are refused; never create exercises or templates for this. Replaces an earlier warm-up. Show it to the user with the weight unit and get their OK first.',
    annotations: WRITE_UPDATE,
    inputSchema: {
      type: 'object',
      properties: {
        units: {
          type: 'array',
          minItems: 1,
          maxItems: 6,
          description: 'The warm-up units in order. One entry = a single warm-up session.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', maxLength: 60, description: 'e.g. "Aufwärmen 1: Push leicht"' },
              exercises: {
                type: 'array',
                minItems: 1,
                maxItems: 20,
                items: {
                  type: 'object',
                  properties: {
                    exercise: { type: 'string', description: 'Exercise id or exact name from list_exercises.' },
                    sets: { type: 'integer', minimum: 1, maximum: 10 },
                    reps: { type: 'integer', minimum: 1, maximum: 100 },
                    weight: { type: 'number', minimum: 0, description: "In the user's weight unit (see get_overview). 0 for bodyweight." },
                    secs: { type: 'integer', minimum: 1, maximum: 600, description: 'Hold time for isometric exercises instead of reps.' },
                    note: { type: 'string', maxLength: 200, description: 'Short cue, e.g. "3 reps in reserve".' },
                  },
                  required: ['exercise', 'sets'],
                  additionalProperties: false,
                },
              },
            },
            required: ['exercises'],
            additionalProperties: false,
          },
        },
        valid_days: {
          type: 'integer',
          minimum: 1,
          maximum: 28,
          description: 'How many days the warm-up stays available before it is removed automatically. Default: 3 days per unit.',
        },
      },
      required: ['units'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      if (!Array.isArray(args.units) || !args.units.length) throw new Error('units must be a non-empty list')
      if (args.units.length > 6) throw new Error('At most 6 units')
      const rows = await loadRows(sb, 'exercises', 'id,name,category')
      const all = [...rows, ...Object.entries(DEFAULT_EXERCISES).filter(([id]) => !rows.some((r) => r.id === id)).map(([id, e]) => ({ id, ...e }))]
      // Only exercises from the active program or the most recent workouts, never old leftovers.
      const { allowed, unit } = await comebackBasis(sb)
      const n = args.units.length
      const plan: Row = {}
      const units: Row[] = []
      args.units.forEach((u: Row, i: number) => {
        if (!Array.isArray(u.exercises) || !u.exercises.length) throw new Error(`Unit ${i + 1} has no exercises`)
        const name = String(u.name ?? '').trim().slice(0, 60) || `Aufwärmen ${i + 1}`
        const ids: string[] = []
        for (const item of u.exercises.slice(0, 20) as Row[]) {
          const ex = findOne(all, item.exercise, 'exercise')
          if (allowed.size && !allowed.has(ex.id)) {
            const names = [...allowed].map((id) => all.find((r) => r.id === id)?.name ?? id).join(', ')
            throw new Error(`"${ex.name}" is neither in the active program nor in the recent workouts. Use one of: ${names}`)
          }
          const t: Row = { sets: clampInt(item.sets, 2, 1, 10) }
          const r = num(item.reps); if (r && r > 0) t.reps = Math.min(100, Math.round(r))
          const w = num(item.weight); if (w !== null && w >= 0 && toKg(w, unit) <= 1000) t.weight = toKg(w, unit)
          const sc = num(item.secs); if (sc && sc > 0) t.secs = Math.min(600, Math.round(sc))
          if (item.note) t.note = String(item.note).slice(0, 200)
          if (!plan[ex.id]) plan[ex.id] = { sessions: Array(n).fill(null) }
          plan[ex.id].sessions[i] = t
          if (!ids.includes(ex.id)) ids.push(ex.id)
        }
        units.push({ name, exercises: ids })
      })
      const validDays = clampInt(args.valid_days, Math.min(28, n * 3), 1, 28)
      const last = await sb.from('workouts').select('date,start_time,domain').neq('domain', 'mobility').order('date', { ascending: false }).limit(1)
      if (last.error) throw dbError(last.error)
      const lw = last.data?.[0]
      const lastTs = lw ? Number(lw.start_time ?? lw.date) : 0
      const pauseModes = ['sick', 'vacation', 'travel']
      const now = Date.now()
      await updateProfile(sb, ctx, 'week_status', (current) => {
        const ws: Row = { ...(current ?? { weekKey: 0, mode: 'normal' }) }
        const mode = currentMode(ws)
        const recent = (Array.isArray(ws.absences) ? ws.absences : []).filter((a: Row) => a && pauseModes.includes(a.mode)).pop()
        const reason = pauseModes.includes(mode) ? mode
          : recent ? recent.mode
          : (ws.lastPause && pauseModes.includes(ws.lastPause.mode) ? ws.lastPause.mode : (ws.comeback?.reason ?? 'break'))
        ws.comeback = {
          key: lastTs,
          status: 'active',
          startedAt: now,
          sessions: n,
          gapDays: lastTs ? Math.floor((now - lastTs) / DAY) : 0,
          reason,
          source: 'claude',
          expiresAt: now + validDays * DAY,
          units,
          plan,
        }
        return ws
      })
      return {
        saved: true,
        weight_unit: unit,
        units: units.map((u) => u.name),
        valid_until: isoDate(now + validDays * DAY),
        note: 'The warm-up shows up on the app start page after its next sync (reopen the app or pull to refresh). It is removed automatically after the last unit or on valid_until.',
      }
    },
  },
  {
    name: 'create_supplement',
    title: 'Supplement anlegen',
    description: "Adds a supplement to the user's stack. Fails if one with the same name exists (use update_supplement).",
    annotations: WRITE_CREATE,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: MAX_NAME },
        dosage: { type: 'string', description: 'e.g. "5"' },
        unit: { type: 'string', description: 'e.g. "g", "mg", "Kapseln"' },
        form: { type: 'string', enum: SUPP_FORMS },
        time_of_day: { type: 'string', enum: SUPP_TIMES },
        frequency: { type: 'string', enum: ['daily', 'weekdays', 'every_x_days'], default: 'daily' },
        weekdays: { type: 'array', items: { type: 'string' }, description: 'For frequency weekdays, e.g. ["monday","thursday"]' },
        every_x_days: { type: 'integer', minimum: 2, maximum: 30 },
        supply: { type: 'number', description: 'Amount in stock now, in the dosage unit. The app counts down from here. 0 = empty.' },
        notes: { type: 'string', maxLength: 500 },
      },
      required: ['name'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      const name = cleanName(args.name, 'name')
      const existing = await loadRows(sb, 'supplements', 'id,name')
      if (existing.some((s) => String(s.name).trim().toLowerCase() === name.toLowerCase())) {
        throw new Error(`A supplement "${name}" already exists. Use update_supplement to change it.`)
      }
      const now = Date.now()
      const { patch, meta } = suppFields({ frequency: 'daily', time_of_day: 'egal', ...args })
      const stock = patch.supply == null ? null : stockFields(patch.supply, null, dosageOf(patch), 0)
      const row = {
        id: newId('sup_'),
        name,
        form: patch.form ?? null,
        time: patch.time ?? 'egal',
        dosage: patch.dosage ?? null,
        unit: patch.unit ?? null,
        frequency: patch.frequency ?? 'daily',
        weekdays: {
          days: meta.days ?? null,
          lastRefillTakenCount: stock?.lastRefillTakenCount ?? 0,
          createdAt: now,
          frequencyValue: meta.frequencyValue ?? null,
          color: null,
          notes: meta.notes ?? null,
          scoopSize: null,
          pausePeriods: [],
        },
        supply: stock?.supply ?? null,
        active: true,
        updated_at: now,
      }
      await insertRow(sb, 'supplements', row, ctx)
      return { created: true, supplement: { id: row.id, name, frequency: row.frequency, time_of_day: row.time } }
    },
  },
  {
    name: 'update_supplement',
    title: 'Supplement ändern',
    description:
      'Changes an existing supplement, found by name or id. Only the fields you pass change. ' +
      'active=false pauses it (history and streak are kept), active=true resumes it.',
    annotations: WRITE_UPDATE,
    inputSchema: {
      type: 'object',
      properties: {
        supplement: { type: 'string', description: 'Current name or id' },
        name: { type: 'string', maxLength: MAX_NAME, description: 'New name' },
        dosage: { type: ['string', 'null'] },
        unit: { type: ['string', 'null'] },
        form: { type: ['string', 'null'], enum: [...SUPP_FORMS, null] },
        time_of_day: { type: ['string', 'null'], enum: [...SUPP_TIMES, null] },
        frequency: { type: 'string', enum: ['daily', 'weekdays', 'every_x_days'] },
        weekdays: { type: 'array', items: { type: 'string' } },
        every_x_days: { type: 'integer', minimum: 2, maximum: 30 },
        supply: { type: ['number', 'null'], description: 'Amount in stock now, in the dosage unit. The app counts down from here. 0 = empty, null = do not track.' },
        notes: { type: ['string', 'null'], maxLength: 500 },
        active: { type: 'boolean' },
      },
      required: ['supplement'],
      additionalProperties: false,
    },
    async run(sb, args) {
      const rows = await loadRows(sb, 'supplements', '*')
      const sup = findOne(rows, args.supplement, 'supplement')
      if (args.name !== undefined) {
        const n = cleanName(args.name, 'name')
        if (rows.some((s) => s.id !== sup.id && String(s.name).trim().toLowerCase() === n.toLowerCase())) {
          throw new Error(`Another supplement is already called "${n}".`)
        }
      }
      const now = Date.now()
      const { patch, meta } = suppFields(args, sup)
      // Pause / resume exactly like the app does (js/supplements.js _setSuppActive).
      if (typeof args.active === 'boolean' && (sup.active !== false) !== args.active) {
        const periods: Row[] = Array.isArray(meta.pausePeriods) ? meta.pausePeriods.map((p: Row) => ({ ...p })) : []
        if (!args.active) periods.push({ from: now, to: null })
        else {
          const open = periods.find((p) => p && !p.to)
          if (open) {
            open.to = now
            // Paused and resumed on the same day: not a real pause (same as the app).
            if (new Date(open.from).toDateString() === new Date(now).toDateString()) periods.splice(periods.indexOf(open), 1)
          }
        }
        meta.pausePeriods = periods
        patch.active = args.active
      }
      // A new amount is what is there now: count from here, like refilling in the app.
      // A new dosage must not change what is left.
      const next = { ...sup, ...patch }
      if (args.supply === undefined && num(sup.supply) && patch.unit !== undefined && patch.unit !== sup.unit) {
        throw new Error('The supply is tracked in the old unit. Pass supply in the new unit as well (null to stop tracking).')
      }
      const left = args.supply !== undefined ? patch.supply : dosageOf(next) && dosageOf(next) !== dosageOf(sup) ? await supplyLeft(sb, sup) : undefined
      if (left != null) {
        // A given amount is a new pack, unless it is empty.
        const stock = stockFields(left, args.supply ? null : num(sup.supply), dosageOf(next), await timesTaken(sb, sup.id))
        patch.supply = stock.supply
        meta.lastRefillTakenCount = stock.lastRefillTakenCount
      }
      if (!Object.keys(patch).length && JSON.stringify(meta) === JSON.stringify(sup.weekdays ?? {})) throw new Error('Nothing to change')
      patch.weekdays = { pausePeriods: [], lastRefillTakenCount: 0, createdAt: Number(sup.updated_at) || now, ...meta }
      await updateRow(sb, 'supplements', sup, patch)
      return { updated: true, supplement: { id: sup.id, name: patch.name ?? sup.name }, changed: Object.keys(patch).filter((k) => k !== 'weekdays') }
    },
  },
  {
    name: 'create_sport',
    title: 'Sportart vorschlagen',
    description:
      "Suggests a new sport for the user's Lab, for anything that is not gym training with sets and not running (e.g. climbing, boxing, swimming). " +
      'The Lab is only in the DSCPLN iPhone app, not in the web app: ask first whether the user has it, otherwise do not call this. ' +
      'It is saved as a draft: the user reviews it in the iPhone app under Training > Lab and accepts, changes or discards it. ' +
      `Duration and effort (1-10) are always logged. Add up to ${MAX_SPORT_BLOCKS} fields, each kind once, only what the user will really write down after a session: ` +
      'distance (km or m), rounds (a number), counter (a number with its own name, e.g. "Routen"), grade (short free text, e.g. "6b+"), focus (one choice from a list). ' +
      'Names in the language of the user. Cannot log sessions and cannot change an existing sport; the user does that in the app.',
    annotations: WRITE_CREATE,
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: MAX_SPORT_NAME },
        icon: { type: 'string', enum: [...SPORT_ICONS], default: 'other' },
        counts_as: { type: 'string', enum: ['training', 'mobility'], default: 'training', description: 'training counts towards the weekly goal, mobility (e.g. yoga, stretching) as a mobility session' },
        fields: {
          type: 'array',
          maxItems: MAX_SPORT_BLOCKS,
          items: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: [...SPORT_BLOCKS] },
              name: { type: 'string', maxLength: MAX_FIELD_NAME, description: 'Only for counter, required there' },
              unit: { type: 'string', enum: ['km', 'm'], description: 'Only for distance' },
              options: { type: 'array', maxItems: MAX_FOCUS, items: { type: 'string', maxLength: MAX_FIELD_NAME }, description: 'Only for focus, required there' },
            },
            required: ['kind'],
            additionalProperties: false,
          },
        },
      },
      required: ['name'],
      additionalProperties: false,
    },
    async run(sb, args, ctx) {
      const name = sportText(args.name, 'name', MAX_SPORT_NAME)
      const icon = args.icon ?? 'other'
      if (!SPORT_ICONS.includes(icon)) throw new Error(`icon must be one of ${SPORT_ICONS.join(', ')}`)
      const countsAs = args.counts_as ?? 'training'
      if (countsAs !== 'training' && countsAs !== 'mobility') throw new Error('counts_as must be training or mobility')
      const fields = parseSportFields(args.fields)
      const existing = await loadRows(sb, 'sports', 'id,name,draft,archived')
      const twin = existing.find((s) => foldName(String(s.name)) === foldName(name))
      if (twin) {
        throw new Error(`The sport "${twin.name}" already exists${twin.draft ? ' as a draft' : twin.archived ? ' in the archive' : ''}. The user can ${twin.draft ? 'review' : 'change'} it in the iPhone app under Training > Lab.`)
      }
      if (existing.filter((s) => s.draft).length >= MAX_DRAFTS) {
        throw new Error(`There are already ${MAX_DRAFTS} drafts. Ask the user to accept or discard some in the iPhone app first.`)
      }
      // Always a draft: only the user turns it into a sport.
      const row = { id: newId('sport_'), name, icon, domain: countsAs === 'mobility' ? 'mobility' : 'gym', fields, draft: true, archived: false, updated_at: Date.now() }
      await insertRow(sb, 'sports', row, ctx)
      return {
        created: true, sport: { id: row.id, name, status: 'draft', fields: describeSportFields(fields) },
        next_step: 'Tell the user to open Training > Lab in the DSCPLN iPhone app (the web app does not show it) and accept the draft there.',
      }
    },
  },
]

export const tools: Tool[] = [...readTools, ...writeTools]

// ---------------------------------------------------------------------------
// JSON-RPC handling
// ---------------------------------------------------------------------------

const INSTRUCTIONS =
  "DSCPLN is a gym and mobility tracking app. These tools read the signed-in user's own training log, " +
  'body weight, supplements and nutrition. Call get_overview first. The user usually writes German; ' +
  "answer in the user's language. Weights are in the unit from get_overview. If week_mode is sick or " +
  'vacation, absences show a recent break, or the last workout was long ago, recommend easing back in with ' +
  'lighter sessions; set_comeback_plan saves a temporary warm-up (one unit or a short plan) into the app. ' +
  'You can also create and change exercises, workout templates, training programs and supplements, ' +
  'and set which muscles an exercise trains (list_muscles, set_exercise_muscles). ' +
  'For other sports, create_sport suggests a sport for the Lab of the iPhone app (not in the web app) as a draft the user accepts there (list_sports first). ' +
  'Nothing can be deleted. Before writing, tell the user exactly what you will create or change and ' +
  'get their OK. Reuse existing exercises and templates by name instead of creating duplicates. ' +
  'Changes appear in the app after its next sync (reopen the app or pull to refresh).'

// deno-lint-ignore no-explicit-any
export async function handleRpc(msg: any, sb: SupabaseClient, ctx: Ctx = { userId: '' }) {
  const { id, method, params } = msg ?? {}
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result })
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

  if (typeof method !== 'string') return fail(-32600, 'Invalid Request')
  if (id === undefined || id === null) return null // notifications/initialized, cancelled, …

  switch (method) {
    case 'initialize': {
      const requested = params?.protocolVersion
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0]
      return ok({ protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({
        tools: tools.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: { title: t.title, ...(t.annotations ?? READ_ONLY) },
        })),
      })
    case 'tools/call': {
      const tool = tools.find((t) => t.name === params?.name)
      if (!tool) return fail(-32602, `Unknown tool: ${params?.name}`)
      if (ctx.healthConsent !== true) {
        return ok({ content: [{ type: 'text', text: `Error: ${NO_CONSENT_MESSAGE}` }], isError: true })
      }
      try {
        const result = await tool.run(sb, params?.arguments ?? {}, ctx)
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: false })
      } catch (e) {
        return ok({ content: [{ type: 'text', text: `Error: ${(e as Error).message}` }], isError: true })
      }
    }
    case 'resources/list':
      return ok({ resources: [] })
    case 'prompts/list':
      return ok({ prompts: [] })
    default:
      return fail(-32601, `Method not found: ${method}`)
  }
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const path = new URL(req.url).pathname

  // OAuth protected resource metadata (RFC 9728). Tells Claude which
  // authorization server (Supabase Auth) issues tokens for this server.
  if (path.includes('/.well-known/oauth-protected-resource')) {
    return json({
      resource: FUNCTION_URL,
      authorization_servers: [`${SUPABASE_URL}/auth/v1`],
      bearer_methods_supported: ['header'],
      resource_name: 'DSCPLN',
    })
  }

  if (req.method === 'GET') {
    // No server-initiated stream: the server is stateless.
    return new Response('Method Not Allowed', { status: 405, headers: { ...corsHeaders, Allow: 'POST, OPTIONS' } })
  }
  if (req.method === 'DELETE') return new Response(null, { status: 204, headers: corsHeaders })
  if (req.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: corsHeaders })

  const token = (req.headers.get('Authorization') ?? '').match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return unauthorized('Missing access token')

  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await sb.auth.getUser(token)
  if (userError || !userData?.user) return unauthorized('Invalid or expired access token')
  const ctx: Ctx = { userId: userData.user.id, healthConsent: hasHealthConsent(userData.user.user_metadata) }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400)
  }

  if (Array.isArray(body)) {
    const results = (await Promise.all(body.map((m) => handleRpc(m, sb, ctx)))).filter(Boolean)
    return results.length ? json(results) : new Response(null, { status: 202, headers: corsHeaders })
  }
  const result = await handleRpc(body, sb, ctx)
  if (!result) return new Response(null, { status: 202, headers: corsHeaders })
  return json(result)
}

if (import.meta.main) Deno.serve(handler)
