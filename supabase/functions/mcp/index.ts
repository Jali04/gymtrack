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

// Epley estimate, only for working sets with weight and reps.
function e1rm(weight: number | null, reps: number | null) {
  if (!weight || !reps || reps <= 0) return null
  if (reps === 1) return weight
  return Math.round(weight * (1 + reps / 30) * 10) / 10
}

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>
type ExMap = Record<string, { name: string; category: string; domain?: string }>

async function loadExerciseMap(sb: SupabaseClient): Promise<ExMap> {
  const { data, error } = await sb.from('exercises').select('id,name,category,domain')
  if (error) throw new Error(error.message)
  const map: ExMap = { ...DEFAULT_EXERCISES }
  for (const r of data ?? []) map[r.id] = { name: r.name, category: r.category, domain: r.domain }
  return map
}

function exerciseName(e: Row, exMap: ExMap) {
  if (e.isCustom) return e.customName || 'Eigene Übung'
  return exMap[e.exId]?.name ?? e.exId ?? 'Unbekannt'
}

// Keeps only sets with a value and only the fields that matter.
function compactSets(sets: Row[] | undefined) {
  const out: Row[] = []
  for (const s of sets ?? []) {
    const c: Row = {}
    if (s.type && s.type !== 'N') c.type = SET_TYPES[s.type] ?? s.type
    for (const k of ['weight', 'reps', 'rpe', 'secs', 'minutes', 'km']) {
      const v = num(s[k])
      if (v !== null) c[k] = v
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

function summarizeWorkout(w: Row, exMap: ExMap) {
  const durationMin = w.end_time && w.start_time ? Math.round((Number(w.end_time) - Number(w.start_time)) / 60000) : null
  return {
    date: isoDate(w.date ?? w.start_time),
    domain: w.domain,
    template: w.template_name ?? null,
    duration_min: durationMin,
    notes: w.notes || undefined,
    exercises: (Array.isArray(w.exercises) ? w.exercises : []).map((e: Row) => ({
      name: exerciseName(e, exMap),
      sets: compactSets(e.sets),
      notes: e.notes || undefined,
    })),
  }
}

// ---------------------------------------------------------------------------
// Tools (all read-only)
// ---------------------------------------------------------------------------

type Tool = {
  name: string
  title: string
  description: string
  inputSchema: Row
  run: (sb: SupabaseClient, args: Row) => Promise<Row>
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }

export const tools: Tool[] = [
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
      for (const r of [profile, lastWorkout, lastWeight, programs, counts]) if (r.error) throw new Error(r.error.message)
      const p: Row = profile.data ?? {}
      const lw = lastWorkout.data?.[0]
      const active = (programs.data ?? []).find((x: Row) => x.id === p.active_program_id)
      const s: Row = p.settings ?? {}
      const lwDate = lw ? Number(lw.date ?? lw.start_time) : null
      return {
        today: isoDate(Date.now()),
        units: { weight: s.unit ?? 'kg' },
        week_mode: p.week_status?.mode ?? 'normal',
        active_program: active ? { name: active.name, schedule: active.schedule } : null,
        last_workout: lw
          ? { date: isoDate(lwDate), template: lw.template_name, domain: lw.domain, days_ago: Math.floor((Date.now() - lwDate!) / DAY) }
          : null,
        total_workouts: counts.count ?? 0,
        latest_body_weight: lastWeight.data?.[0]
          ? { date: isoDate(lastWeight.data[0].date), weight: num(lastWeight.data[0].weight), body_fat: num(lastWeight.data[0].bf) }
          : null,
        weekly_goal: s.weeklyGoal ?? undefined,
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
      const [{ data, error }, exMap] = await Promise.all([q, loadExerciseMap(sb)])
      if (error) throw new Error(error.message)
      return { days, count: data?.length ?? 0, workouts: (data ?? []).map((w: Row) => summarizeWorkout(w, exMap)) }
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
      const exMap = await loadExerciseMap(sb)
      const exact = Object.entries(exMap)
        .filter(([id, e]) => id.toLowerCase() === query || e.name.toLowerCase() === query)
        .map(([id]) => id)
      const matchIds = exact.length
        ? exact
        : Object.entries(exMap).filter(([, e]) => e.name.toLowerCase().includes(query)).map(([id]) => id)
      const { data, error } = await sb.from('workouts').select('date,start_time,exercises').order('date', { ascending: false }).limit(500)
      if (error) throw new Error(error.message)
      const sessions: Row[] = []
      for (const w of data ?? []) {
        for (const e of (Array.isArray(w.exercises) ? w.exercises : []) as Row[]) {
          const hit = e.isCustom ? String(e.customName ?? '').toLowerCase().includes(query) : matchIds.includes(e.exId)
          if (!hit) continue
          const sets = compactSets(e.sets)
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
      return { found: true, sessions: sessions.slice(0, limit) }
    },
  },
  {
    name: 'list_exercises',
    title: 'Übungen',
    description: "All exercises in the user's library with category and domain (gym or mobility).",
    inputSchema: {
      type: 'object',
      properties: { domain: { type: 'string', enum: ['gym', 'mobility'] } },
      additionalProperties: false,
    },
    async run(sb, args) {
      const exMap = await loadExerciseMap(sb)
      const list = Object.entries(exMap)
        .map(([id, e]) => ({ id, name: e.name, category: e.category, domain: e.domain ?? 'gym' }))
        .filter((e) => !args.domain || e.domain === args.domain)
      return { count: list.length, exercises: list }
    },
  },
  {
    name: 'get_templates_and_programs',
    title: 'Vorlagen und Pläne',
    description: 'Workout templates (with their exercises) and training programs (weekday schedule), including which program is active.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async run(sb) {
      const [tpl, prog, profile, exMap] = await Promise.all([
        sb.from('templates').select('id,name,type,exercise_ids,domain'),
        sb.from('programs').select('id,name,schedule'),
        sb.from('profiles').select('active_program_id').maybeSingle(),
        loadExerciseMap(sb),
      ])
      for (const r of [tpl, prog, profile]) if (r.error) throw new Error(r.error.message)
      const tplNames: Record<string, string> = {}
      const templates = (tpl.data ?? []).map((t: Row) => {
        tplNames[t.id] = t.name
        return {
          name: t.name,
          type: t.type,
          domain: t.domain,
          exercises: (Array.isArray(t.exercise_ids) ? t.exercise_ids : []).map((id: string) => exMap[id]?.name ?? id),
        }
      })
      const programs = (prog.data ?? []).map((p: Row) => ({
        name: p.name,
        active: p.id === profile.data?.active_program_id,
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
      const { data, error } = await sb
        .from('measurements')
        .select('date,weight,bf,note')
        .gte('date', Date.now() - days * DAY)
        .order('date', { ascending: false })
      if (error) throw new Error(error.message)
      return {
        days,
        entries: (data ?? []).map((m: Row) => ({ date: isoDate(m.date), weight: num(m.weight), body_fat: num(m.bf), note: m.note || undefined })),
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
      if (supps.error) throw new Error(supps.error.message)
      if (log.error) throw new Error(log.error.message)
      const taken: Record<string, number> = {}
      for (const l of log.data ?? []) if (l.taken) taken[l.supp_id] = (taken[l.supp_id] ?? 0) + 1
      const list = (supps.data ?? [])
        .filter((s: Row) => args.include_inactive === true || s.active !== false)
        .map((s: Row) => ({
          name: s.name,
          active: s.active !== false,
          dosage: [s.dosage, s.unit].filter(Boolean).join(' ') || undefined,
          form: s.form || undefined,
          time: s.time || undefined,
          frequency: s.frequency || undefined,
          weekdays: s.weekdays || undefined,
          supply_left: num(s.supply) ?? undefined,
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
      for (const r of [goals, logs, plans]) if (r.error) throw new Error(r.error.message)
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
]

// ---------------------------------------------------------------------------
// JSON-RPC handling
// ---------------------------------------------------------------------------

const INSTRUCTIONS =
  "DSCPLN is a gym and mobility tracking app. These tools read the signed-in user's own training log, " +
  'body weight, supplements and nutrition. Call get_overview first. The user usually writes German; ' +
  "answer in the user's language. Weights are in the unit from get_overview. If week_mode is sick or " +
  'vacation, or the last workout was long ago, recommend easing back in with lighter sessions.'

// deno-lint-ignore no-explicit-any
export async function handleRpc(msg: any, sb: SupabaseClient) {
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
          annotations: { title: t.title, ...READ_ONLY },
        })),
      })
    case 'tools/call': {
      const tool = tools.find((t) => t.name === params?.name)
      if (!tool) return fail(-32602, `Unknown tool: ${params?.name}`)
      try {
        const result = await tool.run(sb, params?.arguments ?? {})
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

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400)
  }

  if (Array.isArray(body)) {
    const results = (await Promise.all(body.map((m) => handleRpc(m, sb)))).filter(Boolean)
    return results.length ? json(results) : new Response(null, { status: 202, headers: corsHeaders })
  }
  const result = await handleRpc(body, sb)
  if (!result) return new Response(null, { status: 202, headers: corsHeaders })
  return json(result)
}

if (import.meta.main) Deno.serve(handler)
