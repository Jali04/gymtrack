// Supplements: rechnen wie die Web-App, speichern, abgleichen.
import { readFileSync } from 'fs';
import { join } from 'path';

import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { dayKey, dayTime, shiftDay } from '../src/core/ease';
import { mergeItem } from '../src/core/edits';
import { fromSupplement, fromSupplementLog, supplementColumns, toSupplement } from '../src/core/rows';
import {
  dayNotice, dayPlan, doseOf, intakesOf, isDueOn, logId, parseAmount, refilled, regularity, stockOf, withActive, withDose,
} from '../src/core/supplements';
import type { Supplement, SupplementLog } from '../src/core/types';
import { fakeDb } from './fake-db';
import { DAY, library, NOW } from './fixtures';

const mockDisk = new Map<string, string>();
let mockDb = fakeDb();
let mockUser: any;
jest.mock('../src/lib/kv', () => ({
  kv: {
    get: (k: string) => mockDisk.get(k) ?? null,
    set: (k: string, v: string) => void mockDisk.set(k, v),
    remove: (k: string) => void mockDisk.delete(k),
  },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
jest.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockDb.client.from(table),
    auth: {
      getUser: async () => ({ data: { user: mockUser }, error: null }),
      signInWithPassword: async () => ({ data: { user: mockUser }, error: null }),
      signOut: async () => ({}),
    },
  },
}));

type App = typeof import('../src/state/store') & typeof import('../src/state/account');
function boot(): App {
  let app!: App;
  jest.isolateModules(() => {
    app = { ...require('../src/state/store'), ...require('../src/state/account') };
  });
  return app;
}
async function signedIn(): Promise<App> {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  return app;
}

const today = dayKey(NOW);
type Patch = Partial<Omit<Supplement, 'dose'>> & { dose?: { amount: string; unit: string | null }; stock?: { size: number | null; takenThen: number } };
const supplement = ({ dose, stock, ...patch }: Patch = {}): Supplement => ({
  id: 's', name: 'Kreatin', form: 'powder', time: 'morgens', dose: { ...(dose ?? { amount: '5', unit: 'g' }), stock: stock?.size ?? null, takenThen: stock?.takenThen ?? 0 }, plan: { frequency: 'daily', days: null, every: null },
  state: { active: true, pauses: [] }, color: null, notes: null, scoop: null, createdAt: NOW - 40 * DAY, ...patch,
});
const tick = (ago: number, suppId = 's', id = ''): SupplementLog => ({ id: id || logId(suppId, shiftDay(today, -ago)), suppId, date: shiftDay(today, -ago), taken: true });
const ticks = (...ago: number[]) => intakesOf(library({ supplement_log: ago.map((a) => tick(a)) }), 's');

/** Die Funktionen der Web-App mit unseren Daten */
function web(s: Supplement, logs: SupplementLog[]) {
  const code = readFileSync(join(__dirname, '../../js/supplements.js'), 'utf8');
  const db = {
    supplements: [{
      id: s.id, name: s.name, dosage: s.dose.amount, frequency: s.plan.frequency, frequencyDays: s.plan.days, frequencyValue: s.plan.every,
      supplySize: s.dose.stock, lastRefillTakenCount: s.dose.takenThen, active: s.state.active, pausePeriods: s.state.pauses, createdAt: s.createdAt, updated_at: s.updated_at,
    }] as any[],
    supplementLog: logs.map((x) => ({ id: x.id, supId: x.suppId, date: x.date, taken: x.taken })),
  };
  const api = new Function('window', 'db', `${code}; return { _wasDueOn, getSupplyStatus, _setSuppActive }`)({}, db);
  return { sup: db.supplements[0], ...api };
}

describe('wie in der Web-App', () => {
  const day = (ago: number) => dayTime(shiftDay(today, -ago));
  const cases: Record<string, Patch> = {
    täglich: {},
    Wochentage: { plan: { frequency: 'weekdays', days: [0, 2, 5], every: null } },
    'ohne Wochentag': { plan: { frequency: 'weekdays', days: null, every: null } },
    'alle drei Tage': { plan: { frequency: 'every_x_days', days: null, every: 3 } },
    'alle X ohne X': { plan: { frequency: 'every_x_days', days: null, every: null } },
    'ohne Rhythmus': { plan: { frequency: null, days: null, every: null } },
    'erst seit fünf Tagen': { createdAt: day(5) },
    'gerade pausiert': { state: { active: false, pauses: [{ from: day(6), to: null }] } },
    'war pausiert': { state: { active: true, pauses: [{ from: day(9), to: day(4) }] } },
    'pausiert ohne Zeitraum': { state: { active: false, pauses: [] } },
    'pausiert mit altem Zeitraum': { state: { active: false, pauses: [{ from: day(9), to: day(7) }] } },
  };
  it.each(Object.keys(cases))('an denselben Tagen dran: %s', (name) => {
    const s = supplement(cases[name]);
    const logs = [tick(1), tick(4), tick(9), { ...tick(2), taken: false }];
    const theirs = web(s, logs);
    const mine = intakesOf(library({ supplement_log: logs }), 's');
    for (let ago = 0; ago < 45; ago++) {
      expect([ago, isDueOn(s, shiftDay(today, -ago), mine)]).toEqual([ago, theirs._wasDueOn(theirs.sup, day(ago))]);
    }
  });

  it('gleicher Vorrat, auch mit zwei Haken am selben Tag', () => {
    const logs = [tick(0), tick(0, 's', 'x'), tick(1), tick(2), tick(3)];
    for (const [size, takenThen, amount, plan] of [
      [100, 0, '5', cases['täglich']], [60, 2, '5', cases['alle drei Tage']], [30, 0, '5', cases['Wochentage']], [25, 0, '5', {}], [27, 0, '5', {}],
      [null, 0, '5', {}], [90, 9, '1', {}], [90, 0, '2.5', cases['ohne Wochentag']],
    ] as const) {
      const s = supplement({ ...plan, stock: { size, takenThen }, dose: { amount, unit: 'g' } });
      const theirs = web(s, logs);
      const { level, remaining, daysLeft } = theirs.getSupplyStatus(theirs.sup);
      const mine = stockOf(s, intakesOf(library({ supplement_log: logs }), 's'));
      expect(mine ?? { level: 'none', rest: null, days: null }).toEqual({ level: mine?.level === 'last' ? 'last' : level, rest: remaining, days: daysLeft });
    }
  });

  it('pausiert und setzt gleich fort', () => {
    for (const [active, pauses, updated_at] of [
      [true, [], undefined], [false, [{ from: Date.now() - 3 * DAY, to: null }], undefined], [false, [{ from: Date.now(), to: null }], undefined],
      [false, [], Date.now() - 5 * DAY], [false, [], Date.now()], [false, [{ from: 1, to: 2 }], undefined],
    ] as const) {
      const s = supplement({ state: { active, pauses: [...pauses] }, updated_at });
      const theirs = web(s, []);
      theirs._setSuppActive(theirs.sup, !active);
      expect(withActive(s, !active, theirs.sup.updated_at).state).toEqual({ active: !active, pauses: theirs.sup.pausePeriods });
    }
  });

  it('liest und schreibt dieselben Zeilen', () => {
    const code = readFileSync(join(__dirname, '../../js/sync.js'), 'utf8');
    const mapping = new Function(`${code.slice(0, code.indexOf('\n};', code.indexOf('const SYNC_MAPPINGS')) + 3)}; return SYNC_MAPPINGS`)();
    for (const s of [supplement(), supplement({ plan: { frequency: 'weekdays', days: [1, 3], every: null }, stock: { size: 90, takenThen: 4 }, notes: 'x', state: { active: false, pauses: [{ from: 5, to: null }] } })]) {
      const row = { id: s.id, updated_at: 9, ...supplementColumns(fromSupplement(s), null) };
      expect(toSupplement(row)).toEqual({ ...s, updated_at: 9 });
      expect(toSupplement(mapping.supplements.toDb(mapping.supplements.toLocal(row)))).toMatchObject(s);
    }
    const log = { id: 'l', ...fromSupplementLog(tick(0)), updated_at: 9 };
    expect(mapping.supplement_log.toDb(mapping.supplement_log.toLocal(log))).toEqual(log);
  });
});

describe('Rechnen', () => {
  it('zeigt, was dran oder genommen ist, und die übrigen aktiven', () => {
    const lib = library({
      supplements: [supplement(), supplement({ id: 'b', name: 'B', plan: { frequency: 'weekdays', days: [], every: null } }), supplement({ id: 'c', name: 'C', state: { active: false, pauses: [] } }), supplement({ id: 'd', name: 'D', state: { active: false, pauses: [] } })],
      supplement_log: [tick(0, 'd')],
    });
    const { items, others } = dayPlan(lib, today);
    expect(items.map((x) => [x.supplement.id, x.due, x.taken])).toEqual([['d', false, true], ['s', true, false]]);
    expect(others.map((x) => x.id)).toEqual(['b']);
  });
  it('zählt für den Tab, was heute offen ist, und merkt knappen Vorrat', () => {
    const paused = { active: false, pauses: [] };
    const stocked = (size: number) => ({ dose: { amount: '5', unit: 'g' }, stock: { size, takenThen: 0 } });
    const notice = (supplements: Supplement[], supplement_log: SupplementLog[] = []) => dayNotice(library({ supplements, supplement_log }), today);
    const three = [supplement(), supplement({ id: 'b', name: 'B' }), supplement({ id: 'c', name: 'C', state: paused })];
    expect(notice(three)).toEqual({ open: 2, low: false });
    expect(notice(three, [tick(0, 'b'), tick(0, 'c')])).toEqual({ open: 1, low: false });
    expect(notice([supplement(stocked(15))])).toEqual({ open: 1, low: true });
    expect(notice([supplement(stocked(15))], [tick(0)])).toEqual({ open: 0, low: true });
    // Leer steht nur in der Zeile. Pausiertes und heute nicht Geplantes warnt nicht.
    expect(notice([supplement(stocked(5))], [tick(0)])).toEqual({ open: 0, low: false });
    expect(notice([supplement({ ...stocked(15), state: paused }), supplement({ ...stocked(15), id: 'b', plan: { frequency: 'weekdays', days: [], every: null } })], [tick(0)])).toEqual({ open: 0, low: false });
    expect(notice([])).toEqual({ open: 0, low: false });
  });
  it('zählt heute erst, wenn es genommen ist, und Pausen gar nicht', () => {
    expect(regularity(supplement(), ticks(1, 2, 3), today)).toEqual({ taken: 3, of: 29 });
    expect(regularity(supplement(), ticks(0, 1, 2, 3), today)).toEqual({ taken: 4, of: 30 });
    expect(regularity(supplement({ createdAt: NOW - 4 * DAY }), ticks(1, 2), today)).toEqual({ taken: 2, of: 4 });
    expect(regularity(supplement({ state: { active: true, pauses: [{ from: NOW - 25 * DAY, to: NOW - 5 * DAY }] } }), ticks(1), today)).toEqual({ taken: 1, of: 9 });
    expect(regularity(supplement({ createdAt: NOW }), ticks(), today)).toBeNull();
  });
  it('misst „alle X Tage“ an der Zahl der Einnahmen', () => {
    const s = supplement({ plan: { frequency: 'every_x_days', days: null, every: 3 } });
    expect(regularity(s, ticks(2, 5, 8), today)).toEqual({ taken: 3, of: 9 });
    expect(regularity(s, ticks(...Array.from({ length: 29 }, (_, i) => i + 1)), today)).toEqual({ taken: 9, of: 9 });
  });
  it('füllt auf und behält beim Ändern der Menge den Rest', () => {
    const s = supplement({ stock: { size: 100, takenThen: 0 } });
    const taken = ticks(0, 1, 2);
    expect(refilled(s, 500, taken).dose).toMatchObject({ stock: 585, takenThen: 3 });
    const more = withDose(s, { amount: '10', unit: 'g' }, taken);
    expect(more.dose).toMatchObject({ stock: 85, takenThen: 3 });
    expect(withDose(s, { amount: '5000', unit: 'mg' }, taken).dose).toMatchObject({ stock: 85_000, takenThen: 3 });
    expect(withDose(s, { amount: '2', unit: 'Kapseln' }, taken).dose.stock).toBeNull();
    const empty = withDose(supplement({ stock: { size: 10, takenThen: 0 } }), { amount: '2', unit: 'g' }, taken);
    expect(stockOf(empty, taken)).toEqual({ rest: 0, days: 0, level: 'empty' });
    expect(stockOf(supplement({ dose: { amount: '0.1', unit: 'g' }, stock: { size: 0.3, takenThen: 0 } }), ticks())!.days).toBe(3);
  });
  it('warnt eine Woche vorher und bei der letzten Portion', () => {
    const left = (size: number, plan = supplement().plan) => stockOf(supplement({ plan, stock: { size, takenThen: 0 } }), ticks())!.level;
    expect([4, 5, 10, 35, 40].map((n) => left(n))).toEqual(['empty', 'last', 'low', 'low', 'ok']);
    expect([5, 10].map((n) => left(n, { frequency: 'every_x_days', days: null, every: 14 }))).toEqual(['last', 'ok']);
  });
  it('Menge, Rhythmus, Vorrat und Pause werden nie aus zwei Ständen gemischt', () => {
    const base = supplement({ stock: { size: 100, takenThen: 0 }, plan: { frequency: 'weekdays', days: [1], every: null } });
    const pauses = [{ from: 1, to: null }];
    const groups = {
      dose: [{ ...base.dose, amount: '5000', unit: 'mg', stock: 100_000 }, { ...base.dose, stock: 600 }], plan: [{ frequency: 'daily', days: [1], every: null }, { frequency: 'weekdays', days: [2], every: null }],
      state: [{ active: false, pauses: [] }, { active: true, pauses }],
    };
    for (const [name, [mine, theirs]] of Object.entries(groups)) {
      expect((mergeItem(base, { ...base, [name]: mine }, { ...base, [name]: theirs }) as any)[name]).toEqual(mine);
    }
  });
  it('versteht Kommas und lehnt Unklares ab', () => {
    const de = (v: string) => parseAmount(v, 'de');
    expect(['2,5', '0.125', '1000', '1,125', '1.5'].map(de)).toEqual([2.5, 0.125, 1000, 1.125, 1.5]);
    expect(['', '0', '-1', '1,23456', 'zwei', '1.000,5', '999999', '1.000', '20.000'].map(de)).toEqual(Array(9).fill(null));
    expect(['1,000', '1.125'].map((v) => parseAmount(v, 'en'))).toEqual([null, 1.125]);
    expect(parseAmount('180000', 'de', 1_000_000)).toBe(180_000);
    expect(doseOf(supplement({ dose: { amount: '1 Messlöffel', unit: null } }))).toBeNull();
    expect(stockOf(supplement({ dose: { amount: '1 Messlöffel', unit: null }, stock: { size: 50, takenThen: 0 } }), ticks(1))).toEqual({ rest: 50, days: null, level: 'ok' });
  });
});

describe('Konto', () => {
  const row = (id = 's') => mockDb.tables.supplements.find((x) => x.id === id)!;
  const logs = () => mockDb.tables.supplement_log.map((x) => x.id).sort();
  const own = (app: App) => app.fullLibrary(app.getState());
  const first = (app: App) => own(app).supplements!.find((x) => x.id === 's')!;

  beforeEach(() => {
    mockDisk.clear();
    mockUser = { id: 'anna', user_metadata: { age_confirmed_18: true, consent_health_version: HEALTH_CONSENT_VERSION } };
    mockDb = fakeDb({
      profiles: [{ id: 'anna', updated_at: 100, active_program_id: null, exercise_flags: {}, week_status: {}, custom_categories: {}, settings: {} }],
      supplements: [{
        id: 's', user_id: 'anna', name: 'Kreatin', form: 'powder', time: 'morgens', dosage: '5', unit: 'g', frequency: 'daily', supply: 100, active: true, updated_at: 5000,
        weekdays: { days: null, frequencyValue: null, lastRefillTakenCount: 0, createdAt: 1000, color: '#c8f135', notes: null, scoopSize: null, pausePeriods: [], spaeter: 'x' }, neu: 1,
      }],
      supplement_log: [{ id: 'web', user_id: 'anna', supp_id: 's', date: shiftDay(today, -1), taken: true, updated_at: 5000 }],
    });
  });

  it('ändert nur, was sich geändert hat, und lässt Unbekanntes stehen', async () => {
    const app = await signedIn();
    const before = structuredClone(row());
    app.saveSupplement(first(app), { ...first(app), notes: 'zum Essen' });
    await app.syncNow();
    expect(row()).toEqual({ ...before, updated_at: expect.any(Number), weekdays: { ...before.weekdays, notes: 'zum Essen' } });
    app.saveSupplement(first(app), { ...first(app), name: 'Creatin' });
    await app.syncNow();
    expect(mockDb.calls.at(-1)!.values).toEqual({ name: 'Creatin', updated_at: expect.any(Number) });
    app.saveSupplement(first(app), first(app));
    expect(app.getState().edits).toEqual([]);
  });
  it('sehr alte Zeilen: nur Wochentage im Feld, oder gar nichts', async () => {
    for (const weekdays of [[1, 3], null]) {
      Object.assign(row(), { weekdays, updated_at: 5000, frequency: 'weekdays', active: true });
      const app = await signedIn();
      expect(first(app)).toMatchObject({ createdAt: 5000, plan: { days: weekdays } });
      app.saveSupplement(first(app), withActive(first(app), false, 9000));
      await app.syncNow();
      expect(row()).toMatchObject({ active: false, weekdays: { ...(weekdays && { days: weekdays }), createdAt: 5000, pausePeriods: [{ from: 9000, to: null }] } });
      expect(first(app).createdAt).toBe(5000);
      mockDisk.clear();
    }
  });
  it('zwei Geräte: Verschiedenes bleibt beides, der Vorrat als Ganzes vom späteren', async () => {
    const app = await signedIn();
    const s = first(app);
    app.saveSupplement(s, { ...s, notes: 'hier', dose: { ...s.dose, stock: 300, takenThen: 1 } });
    Object.assign(row(), { name: 'Creatin', supply: 600, updated_at: Date.now() + 60_000, weekdays: { ...row().weekdays, lastRefillTakenCount: 7 } });
    await app.syncNow();
    expect(row()).toMatchObject({ name: 'Creatin', supply: 600, weekdays: { notes: 'hier', lastRefillTakenCount: 7, spaeter: 'x' } });
  });

  it('legt viele Haken in einer Anfrage an, nach ihrem Supplement', async () => {
    const app = await signedIn();
    const ids = Array.from({ length: 60 }, (_, i) => `n${String(i).padStart(2, '0')}`);
    ids.forEach((id) => app.saveSupplement(null, supplement({ id, name: id })));
    app.setTaken(ids, today, true);
    app.setTaken(['n00'], today, true);
    mockDb.calls.length = 0;
    await app.syncNow();
    const inserts = mockDb.calls.filter((c) => c.table === 'supplement_log');
    expect(inserts.map((c) => c.values.length)).toEqual([50, 10]);
    expect(mockDb.calls.findIndex((c) => c.table === 'supplement_log')).toBe(60);
    expect(logs()).toHaveLength(61);
    expect(app.getState()).toMatchObject({ edits: [], sync: 'idle' });
    expect(own(app).supplement_log).toHaveLength(61);
  });
  it('nimmt alle Haken eines Tages zurück und kann sie neu setzen', async () => {
    const yesterday = shiftDay(today, -1);
    mockDb.tables.supplement_log.push({ id: 'web2', user_id: 'anna', supp_id: 's', date: yesterday, taken: true, updated_at: Date.now() + 9_000_000 });
    const app = await signedIn();
    app.setTaken(['s'], yesterday, false);
    expect(intakesOf(own(app), 's').total).toBe(0);
    await app.syncNow();
    expect(logs()).toEqual([]);
    app.setTaken(['s'], yesterday, true);
    await app.syncNow();
    expect(logs()).toEqual([logId('s', yesterday)]);
  });
  it('setzt einen Haken neu, auch wenn die Uhr des löschenden Geräts vorging', async () => {
    const id = logId('s', today);
    const ahead = Date.now() + 9_000_000;
    mockDb.tables.supplement_log.push({ id, user_id: 'anna', supp_id: 's', date: today, taken: true, updated_at: ahead });
    await mockDb.client.from('supplement_log').delete().match({ id });
    const app = await signedIn();
    app.setTaken(['s'], today, true);
    await app.syncNow();
    expect(logs()).toEqual([id, 'web'].sort());
    expect(mockDb.tables.supplement_log.find((x) => x.id === id)!.updated_at).toBe(ahead + 1);
    expect(app.getState()).toMatchObject({ edits: [], sync: 'idle' });
  });
  it('woanders später zurückgenommen: der ältere Haken von hier kommt nicht wieder', async () => {
    const id = logId('s', today);
    const app = await signedIn();
    app.setTaken(['s'], today, true);
    const later = Date.now() + 60_000;
    mockDb.tables.supplement_log.push({ id, user_id: 'anna', supp_id: 's', date: today, taken: true, updated_at: later });
    mockDb.hooks.now = later + 1000;
    await mockDb.client.from('supplement_log').delete().match({ id });
    await app.syncNow();
    expect(logs()).toEqual(['web']);
    expect(intakesOf(own(app), 's').days.has(today)).toBe(false);
    expect(app.getState()).toMatchObject({ edits: [], sync: 'idle' });
  });
  it('alte Löschmarke und abgebrochene Verbindung: der Haken geht trotzdem nicht verloren', async () => {
    const id = logId('s', today);
    mockDb.tables.supplement_log.push({ id, user_id: 'anna', supp_id: 's', date: today, taken: true, updated_at: Date.now() + 9_000_000 });
    await mockDb.client.from('supplement_log').delete().match({ id });
    const app = await signedIn();
    app.setTaken(['s'], today, true);
    mockDb.hooks.offline = true;
    await app.syncNow();
    mockDb.hooks.offline = false;
    await app.syncNow();
    expect(logs()).toEqual([id, 'web'].sort());
  });
  it('lag schon im Konto und wurde dort gelöscht: kommt nicht wieder, auch wenn die Uhr hier vorgeht', async () => {
    const app = await signedIn();
    app.setTaken(['s'], today, true);
    mockDb.hooks.loseAnswer = true;
    await app.syncNow();
    mockDb.hooks.now = Date.now() - 60_000;
    await mockDb.client.from('supplement_log').delete().match({ id: logId('s', today) });
    await app.syncNow();
    expect(logs()).toEqual(['web']);
    expect(app.getState().edits).toEqual([]);
  });
  it('das Formular der Web-App täuscht keinen neuen Rhythmus vor', async () => {
    const app = await signedIn();
    app.saveSupplement(first(app), { ...first(app), plan: { frequency: 'weekdays', days: [1], every: null } });
    Object.assign(row(), { updated_at: Date.now() + 60_000, weekdays: { ...row().weekdays, days: [], frequencyValue: 2, notes: 'Web' } });
    await app.syncNow();
    expect(row()).toMatchObject({ frequency: 'weekdays', weekdays: { days: [1], notes: 'Web' } });
  });
  it('gleichzeitig auf zwei Geräten abgehakt ergibt eine Zeile', async () => {
    const [a, b] = [await signedIn(), await signedIn()];
    a.setTaken(['s'], today, true);
    b.setTaken(['s'], today, true);
    await a.syncNow();
    await b.syncNow();
    expect(logs()).toHaveLength(2);
    expect(b.getState()).toMatchObject({ edits: [], sync: 'idle' });
  });
  it('geht die Antwort verloren, bleibt der Haken und verdoppelt sich nicht', async () => {
    const app = await signedIn();
    app.setTaken(['s'], today, true);
    mockDb.hooks.loseAnswer = true;
    await app.syncNow();
    expect(app.getState().sync).toBe('failed');
    expect(intakesOf(own(app), 's').total).toBe(2);
    await app.syncNow();
    expect(logs()).toHaveLength(2);
    expect(app.getState()).toMatchObject({ edits: [], sync: 'idle' });
  });
  it('während des Hochladens zurückgenommen: der Haken verschwindet auch im Konto', async () => {
    const app = await signedIn();
    app.setTaken(['s'], today, true);
    mockDb.hooks.before = (op, table) => {
      if (op !== 'insert' || table !== 'supplement_log') return;
      mockDb.hooks.before = undefined;
      app.setTaken(['s'], today, false);
    };
    await app.syncNow();
    await app.syncNow();
    expect(logs()).toEqual(['web']);
    expect(intakesOf(own(app), 's').days.has(today)).toBe(false);
  });
  it('lehnt die Datenbank ab, bleiben die Haken hier und der Rest geht durch', async () => {
    const app = await signedIn();
    app.setTaken(['s'], today, true);
    app.saveWeeklyGoal(4);
    mockDb.hooks.before = (_op, table) => { mockDb.hooks.reject = table === 'supplement_log' ? { code: '23514' } : undefined; };
    await app.syncNow();
    expect(mockDb.tables.profiles[0].settings).toEqual({ weeklyGoal: 4 });
    expect(app.getState()).toMatchObject({ sync: 'failed', edits: [{ table: 'supplement_log' }] });
    mockDb.hooks.before = mockDb.hooks.reject = undefined;
    await app.syncNow();
    expect(logs()).toHaveLength(2);
  });
  it('eine Kontokopie aus einer älteren App-Version gilt als noch nicht geladen', async () => {
    await signedIn();
    const copy = JSON.parse(mockDisk.get('library:anna')!);
    delete copy.supplements;
    delete copy.supplement_log;
    mockDisk.set('library:anna', JSON.stringify(copy));
    const app = boot();
    expect(app.supplementsReady(app.getState())).toBe(false);
    app.setTaken(['s'], today, true);
    expect(app.getState().edits).toEqual([]);
    await app.syncNow();
    expect(app.supplementsReady(app.getState())).toBe(true);
  });
  it('ohne Konto angelegt und dann übernommen: Gleichnamiges wird eins', async () => {
    const guest = boot();
    guest.saveSupplement(null, supplement({ id: 'g1', name: ' kreatin ' }));
    guest.saveSupplement(null, supplement({ id: 'g2', name: 'Zink' }));
    guest.saveSupplement(null, supplement({ id: 'g3', name: 'KREATIN' }));
    guest.setTaken(['g1', 'g2', 'g3'], today, true);
    guest.setTaken(['g1'], shiftDay(today, -1), true);
    guest.setTaken(['g2'], shiftDay(today, -2), true);
    guest.setTaken(['g2'], shiftDay(today, -2), false);
    expect(guest.getState().edits).toHaveLength(7);
    const app = await signedIn();
    expect(app.getState().guestWaiting).toBe(3);
    app.adoptGuest();
    await app.syncNow();
    expect(mockDb.tables.supplements.map((x) => x.name)).toEqual(['Kreatin', 'Zink']);
    // Der übernommene Haken von heute zieht nichts vom Vorrat im Konto ab.
    expect(stockOf(first(app), intakesOf(own(app), 's'))!.rest).toBe(95);
    expect(logs()).toEqual([logId('g2', today), logId('s', today), 'web'].sort());
  });
});
