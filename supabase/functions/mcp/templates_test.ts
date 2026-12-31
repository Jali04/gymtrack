// Sets and reps in templates written by Claude. Runs against a small in-memory stand-in for the database.
import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { handleRpc } from './index.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

function fakeDb(templates: Row[] = []) {
  const db: Record<string, Row[]> = {
    templates,
    programs: [],
    exercises: [{ id: 'plank', name: 'Plank', category: 'Core', domain: 'gym', updated_at: 1 }],
    sports: [],
    profiles: [{ id: 'u1', updated_at: 1, exercise_flags: { plank: { type: 'isometric' } }, settings: {}, custom_categories: {} }],
  }
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = []
    let patch: Row | null = null
    let single = false
    let cols = '*'
    const run = () => {
      const rows = db[table].filter((r) => filters.every((f) => f(r)))
      if (patch) rows.forEach((r) => Object.assign(r, structuredClone(patch)))
      const data = structuredClone(cols === '*' ? rows : rows.map((r) => Object.fromEntries(cols.split(',').map((c) => [c, r[c]]))))
      return { data: single ? data[0] ?? null : data, error: null }
    }
    const q: Row = {
      select: (c: string) => (cols = c, q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
      maybeSingle: () => (single = true, q),
      update: (p: Row) => (patch = p, q),
      insert: (r: Row) => (db[table].push(structuredClone(r)), Promise.resolve({ error: null })),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    }
    return q
  }
  return { db, sb: { from } as unknown as SupabaseClient }
}

async function call(sb: SupabaseClient, name: string, args: Row) {
  const res = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, sb, { userId: 'u1', healthConsent: true }) as Row
  const text = res.result?.content?.[0]?.text ?? res.error?.message
  return { failed: !!res.error || !!res.result?.isError, text }
}

const stored = () => [{ id: 't1', name: 'Push', type: 'training', domain: 'gym', exercise_ids: ['e1', 'e4'], updated_at: 5,
  targets: { e1: { sets: 3, repsMin: 8, repsMax: 12, later: 'x' }, e4: { sets: 2 } } }]

Deno.test('create_template stores sets and reps, also for a new exercise', async () => {
  const { db, sb } = fakeDb()
  const res = await call(sb, 'create_template', { name: 'Push', exercises: [
    { name: 'Bankdrücken', sets: 3, reps_min: 8, reps_max: 12 },
    { name: 'Plank', sets: 3 },
    { name: 'Dips am Gerät', type: 'strength', sets: 2, reps_min: 10 },
    'Klimmzüge',
  ] })
  assertEquals(res.failed, false, res.text)
  const [t] = db.templates
  assertEquals(t.exercise_ids.length, 4)
  assertEquals(t.targets, { e1: { sets: 3, repsMin: 8, repsMax: 12 }, plank: { sets: 3 }, [t.exercise_ids[2]]: { sets: 2, repsMin: 10, repsMax: 10 } })
  assertStringIncludes(res.text, '3 sets × 8-12 reps')
  assertStringIncludes((await call(sb, 'get_templates_and_programs', {})).text, '2 sets × 10 reps')
})

Deno.test('create_template with plain names still works and stores no targets', async () => {
  const { db, sb } = fakeDb()
  assertEquals((await call(sb, 'create_template', { name: 'Push', exercises: ['Bankdrücken'] })).failed, false)
  assertEquals(db.templates[0].targets, null)
})

Deno.test('a bad target writes nothing', async () => {
  const bad: [Row, string][] = [
    [{ sets: 11 }, 'sets'], [{ sets: 0 }, 'sets'], [{ sets: 2.5 }, 'sets'], [{ sets: 'viele' }, 'sets'], [{ reps_max: 51 }, 'reps_max'],
    [{ reps_min: 12, reps_max: 8 }, 'larger'], [{ reps: '8-12' }, 'reps_min'],
  ]
  for (const [target, message] of bad) {
    const { db, sb } = fakeDb()
    const res = await call(sb, 'create_template', { name: 'Push', exercises: [{ name: 'Neu', type: 'strength' }, { name: 'Bankdrücken', ...target }] })
    assertEquals(res.failed, true, JSON.stringify(target))
    assertStringIncludes(res.text, message)
    assertEquals([db.templates.length, db.exercises.length], [0, 1])
  }
  const { sb } = fakeDb()
  assertStringIncludes((await call(sb, 'create_template', { name: 'Core', exercises: [{ name: 'Plank', reps_min: 8 }] })).text, 'no reps')
  const twice = [{ name: 'Bankdrücken', sets: 1 }, { name: 'Bankdrücken', sets: 3 }]
  assertStringIncludes((await call(sb, 'create_template', { name: 'Push', exercises: twice })).text, 'listed twice')
})

Deno.test('update_template keeps targets that are not mentioned', async () => {
  const { db, sb } = fakeDb(stored())
  await call(sb, 'update_template', { template: 'Push', new_name: 'Push A' })
  assertEquals(db.templates[0].targets, stored()[0].targets)
  // New order, plain names: nothing lost, unknown fields neither.
  await call(sb, 'update_template', { template: 'Push A', exercises: ['Schulterdrücken', { name: 'Bankdrücken', sets: 4 }, 'Klimmzüge'] })
  assertEquals(db.templates[0].exercise_ids, ['e4', 'e1', 'e5'])
  assertEquals(db.templates[0].targets, { e4: { sets: 2 }, e1: { sets: 4, repsMin: 8, repsMax: 12, later: 'x' } })
})

Deno.test('update_template removes targets with null and with the exercise', async () => {
  const { db, sb } = fakeDb(stored())
  await call(sb, 'update_template', { template: 'Push', exercises: [{ name: 'Bankdrücken', reps_min: null, reps_max: null }] })
  assertEquals(db.templates[0].targets, { e1: { sets: 3, later: 'x' } })
  await call(sb, 'update_template', { template: 'Push', exercises: ['Klimmzüge'] })
  assertEquals(db.templates[0].targets, null)
})

Deno.test('update_template with one end of the reps keeps the other', async () => {
  const cases: [Row, Row][] = [
    [{ reps_max: 10 }, { repsMin: 8, repsMax: 10 }],
    [{ reps_min: 10 }, { repsMin: 10, repsMax: 12 }],
    [{ reps_max: 6 }, { repsMin: 6, repsMax: 6 }],
    [{ reps_min: 15 }, { repsMin: 15, repsMax: 15 }],
    [{ reps_min: null, reps_max: 10 }, { repsMin: 10, repsMax: 10 }],
    [{ reps_min: 9, reps_max: null }, { repsMin: 9, repsMax: 9 }],
    [{ reps_max: null }, {}],
  ]
  for (const [input, reps] of cases) {
    const { db, sb } = fakeDb(stored())
    const res = await call(sb, 'update_template', { template: 'Push', exercises: [{ name: 'Bankdrücken', ...input }] })
    assertEquals(res.failed, false, res.text)
    assertEquals(db.templates[0].targets, { e1: { sets: 3, later: 'x', ...reps } }, JSON.stringify(input))
  }
  const { db, sb } = fakeDb()
  await call(sb, 'create_template', { name: 'Push', exercises: [{ name: 'Bankdrücken', reps_max: 12 }] })
  assertEquals(db.templates[0].targets, { e1: { repsMin: 12, repsMax: 12 } })
})

Deno.test('update_template keeps its own exercise when another one has the same name', async () => {
  const { db, sb } = fakeDb([{ ...stored()[0], exercise_ids: ['r2'], targets: { r2: { sets: 3 } } }])
  for (const id of ['r1', 'r2']) db.exercises.push({ id, name: 'Rudern', category: '', domain: 'gym', updated_at: 1 })
  await call(sb, 'update_template', { template: 'Push', exercises: ['Rudern', 'Klimmzüge'] })
  assertEquals(db.templates[0].exercise_ids, ['r2', 'e5'])
  assertEquals(db.templates[0].targets, { r2: { sets: 3 } })
})
