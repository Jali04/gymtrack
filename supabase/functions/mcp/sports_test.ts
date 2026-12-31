// Sports suggested by Claude: always a draft, checked like in the app, nothing else is touched.
import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { handleRpc, tools } from './index.ts'

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>

function setup(sports: Row[] = []) {
  const from = (table: string) => {
    if (table !== 'sports') throw new Error(`unexpected table ${table}`)
    return {
      select: () => Promise.resolve({ data: structuredClone(sports), error: null }),
      insert: (r: Row) => (sports.push(structuredClone(r)), Promise.resolve({ error: null })),
    }
  }
  const sb = { from } as unknown as SupabaseClient
  const call = async (name: string, args: Row = {}, healthConsent = true) => {
    const res = await handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, sb, { userId: 'u1', healthConsent }) as Row
    return { failed: !!res.result.isError, text: res.result.content[0].text as string }
  }
  return { sports, call }
}

Deno.test('create_sport saves a checked draft in the shape of the app', async () => {
  const { sports, call } = setup()
  const res = await call('create_sport', {
    name: '  Klettern\n(Halle) ', icon: 'climbing',
    fields: [{ kind: 'grade' }, { kind: 'counter', name: 'Routen', unit: 'km' }, { kind: 'focus', options: ['Technik, Kraft', 'technik kraft', 'Vorstieg'] }],
  })
  assertEquals(res.failed, false, res.text)
  const { id, updated_at, ...row } = sports[0]
  assertEquals([id.startsWith('sport_'), updated_at > 0], [true, true])
  assertEquals(row, {
    user_id: 'u1', name: 'Klettern (Halle)', icon: 'climbing', domain: 'gym', draft: true, archived: false,
    fields: [
      { id: 'counter', kind: 'counter', name: 'Routen' }, { id: 'grade', kind: 'grade' },
      { id: 'focus', kind: 'focus', options: ['technik kraft', 'Vorstieg'] },
    ],
  })
  assertStringIncludes((await call('list_sports')).text, '"status":"draft"')
})

Deno.test('a draft cannot be passed off as accepted', async () => {
  const { sports, call } = setup()
  await call('create_sport', { name: 'Yoga', counts_as: 'mobility', draft: false, archived: true, id: 'x', user_id: 'u2' })
  assertEquals([sports[0].draft, sports[0].archived, sports[0].user_id, sports[0].domain, sports[0].id === 'x'], [true, false, 'u1', 'mobility', false])
})

Deno.test('bad input writes nothing', async () => {
  const bad: [Row, string][] = [
    [{}, 'required'], [{ name: 'x'.repeat(41) }, 'too long'], [{ name: 'A', icon: 'constructor' }, 'icon'], [{ name: 'A', counts_as: 'gym' }, 'counts_as'],
    [{ name: 'A', fields: 'grade' }, 'list'], [{ name: 'A', fields: [{ kind: 'effort' }] }, 'kind'], [{ name: 'A', fields: [null] }, 'kind'],
    [{ name: 'A', fields: [{ kind: 'counter' }] }, 'required'], [{ name: 'A', fields: [{ kind: 'focus', options: [] }] }, 'options'],
    [{ name: 'A', fields: [{ kind: 'focus', options: Array(9).fill('x') }] }, 'at most 8'], [{ name: 'A', fields: [{ kind: 'distance', unit: 'mi' }] }, 'unit'],
    [{ name: 'A', fields: [{ kind: 'grade' }, { kind: 'grade' }] }, 'once'],
    [{ name: 'A', fields: [{ kind: 'grade' }, { kind: 'rounds' }, { kind: 'distance' }, { kind: 'focus', options: ['x'] }] }, 'At most 3'],
  ]
  for (const [args, message] of bad) {
    const { sports, call } = setup()
    const res = await call('create_sport', args)
    assertEquals(res.failed, true, JSON.stringify(args))
    assertStringIncludes(res.text, message)
    assertEquals(sports.length, 0)
  }
})

Deno.test('no duplicates and no pile of drafts', async () => {
  const { sports, call } = setup([{ id: 's1', name: 'Bóxen', draft: false, archived: true, domain: 'gym', fields: [{ id: 'n', kind: 'newer' }] }])
  assertStringIncludes((await call('create_sport', { name: 'boxen' })).text, 'archive')
  for (let i = 0; i < 5; i++) assertEquals((await call('create_sport', { name: `Sport ${i}` })).failed, false)
  assertStringIncludes((await call('create_sport', { name: 'Noch einer' })).text, 'already 5 drafts')
  assertEquals(sports.length, 6)
  assertStringIncludes((await call('list_sports')).text, '"status":"archived","fields":[]')
})

Deno.test('without consent nothing is read or written', async () => {
  const { sports, call } = setup()
  assertEquals([(await call('list_sports', {}, false)).failed, (await call('create_sport', { name: 'A' }, false)).failed, sports.length], [true, true, 0])
})

Deno.test('no tool deletes', () => {
  assertEquals(tools.filter((t) => /delete|remove/.test(t.name)), [])
})
