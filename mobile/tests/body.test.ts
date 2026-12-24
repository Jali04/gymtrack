// Körpergewicht und Wochenziel: rechnen, speichern, abgleichen.
import { readFileSync } from 'fs';
import { join } from 'path';

import { measuredAt, measurementsOf, weightCurve, weightTrend } from '../src/core/body';
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { dayKey, dayTime, shiftDay } from '../src/core/ease';
import { withSaved } from '../src/core/edits';
import { fromMeasurement, toMeasurement } from '../src/core/rows';
import type { Measurement } from '../src/core/types';
import { fakeDb } from './fake-db';
import { library, NOW } from './fixtures';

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
const profile = () => mockDb.tables.profiles[0];
const today = dayKey(NOW);
const at = (ago: number, weight: number, id = `m${ago}-${weight}`): Measurement => ({ id, date: dayTime(shiftDay(today, -ago)), weight });

beforeEach(() => {
  mockDisk.clear();
  mockUser = { id: 'anna', user_metadata: { age_confirmed_18: true, consent_health_version: HEALTH_CONSENT_VERSION } };
  mockDb = fakeDb({
    profiles: [{
      id: 'anna', updated_at: 100, active_program_id: null, exercise_flags: {}, week_status: {}, custom_categories: {},
      settings: { unit: 'kg', theme: 'light', aiPersona: 'x', weeklyGoal: 3, restTimer: { sec: 90, sound: false }, neu: { a: 1 } },
    }],
    measurements: [{ id: 'm', user_id: 'anna', date: 1000, weight: 80.25, bf: 18, note: 'früh', updated_at: 100, spaeter: 'x' }],
  });
});

describe('Rechnen', () => {
  it('mittelt sieben Kalendertage und zählt jeden Tag einmal', () => {
    const curve = weightCurve([at(0, 80), at(0, 82, 'b'), at(6, 79), at(7, 60)]);
    expect(curve.map((p) => p.average)).toEqual([60, 69.5, 80]);
    expect(curve[2].day).toBe(today);
  });
  it('vergleicht mit der Woche vor vier Wochen, aber nur bei genug Tagen', () => {
    const list = [at(0, 80), at(2, 81), at(28, 82), at(30, 83)];
    expect(weightTrend(list, NOW)).toBeCloseTo(-2);
    expect(weightTrend(list.slice(0, 3), NOW)).toBeNull();
    expect(weightTrend([], NOW)).toBeNull();
  });
  it('lässt Unlesbares weg und sortiert', () => {
    expect(measurementsOf(library({ measurements: [at(3, 80), at(1, 81), at(2, 0), { ...at(0, 80), date: NaN }] })).map((m) => m.weight)).toEqual([81, 80]);
    expect(measurementsOf(library({ measurements: undefined }))).toEqual([]);
  });
  it('behält die Uhrzeit, solange der Tag gleich bleibt', () => {
    const early = dayTime(today) - 5 * 3_600_000;
    expect(measuredAt(today, NOW, early)).toBe(early);
    expect(measuredAt(today, NOW)).toBe(NOW);
    expect(measuredAt('2026-12-01', NOW, early)).toBe(dayTime('2026-12-01'));
  });
});

it('die Web-App liest und schreibt eine Messung unverändert', () => {
  const code = readFileSync(join(__dirname, '../../js/sync.js'), 'utf8');
  const mapping = new Function(`${code.slice(0, code.indexOf('\n};', code.indexOf('const SYNC_MAPPINGS')) + 3)}; return SYNC_MAPPINGS.measurements`)();
  for (const m of [{ id: 'a', date: 5000, weight: 81.6466, bf: 17.5, note: 'x', updated_at: 9 }, { id: 'b', date: 5000, weight: 80, bf: null, note: null, updated_at: 9 }]) {
    const row = { id: m.id, ...fromMeasurement(m), updated_at: m.updated_at };
    expect(mapping.isUploadable(mapping.toLocal(row))).toBe(true);
    expect(mapping.toDb(mapping.toLocal(row))).toEqual(row);
    expect(toMeasurement(row)).toEqual(m);
  }
});

describe('Wochenziel', () => {
  it('ändert in den Einstellungen nur diesen einen Wert', async () => {
    const app = await signedIn();
    const before = structuredClone(profile());
    app.saveWeeklyGoal(4);
    expect(app.fullLibrary(app.getState()).profile.settings).toMatchObject({ weeklyGoal: 4, unit: 'kg' });
    await app.syncNow();
    expect(profile()).toEqual({ ...before, updated_at: expect.any(Number), settings: { ...before.settings, weeklyGoal: 4 } });
    expect(mockDb.calls.map((c) => Object.keys(c.values).sort())).toEqual([['settings', 'updated_at']]);
    expect(app.getState()).toMatchObject({ edits: [], sync: 'idle' });
  });
  it('lässt stehen, was die Web-App währenddessen einstellt', async () => {
    const app = await signedIn();
    app.saveWeeklyGoal(5);
    mockDb.hooks.before = () => {
      mockDb.hooks.before = undefined;
      Object.assign(profile(), { updated_at: Date.now() + 5000, settings: { ...profile().settings, theme: 'dark', neu: { a: 2 } } });
    };
    await app.syncNow();
    expect(profile().settings).toMatchObject({ theme: 'dark', neu: { a: 2 }, weeklyGoal: 5, aiPersona: 'x' });
  });
  it('die spätere Änderung gewinnt', async () => {
    const app = await signedIn();
    app.saveWeeklyGoal(5);
    Object.assign(profile(), { updated_at: Date.now() + 5000, settings: { ...profile().settings, weeklyGoal: 2 } });
    await app.syncNow();
    expect(profile().settings.weeklyGoal).toBe(2);
    expect(app.getState().library.profile.settings.weeklyGoal).toBe(2);
  });
  it('kommt auch in ein Konto ohne Einstellungen', async () => {
    profile().settings = null;
    const app = await signedIn();
    app.saveWeeklyGoal(6);
    await app.syncNow();
    expect(profile().settings).toEqual({ weeklyGoal: 6 });
  });
  it('Änderungen aus der letzten App-Version ohne dieses Feld rühren die Einstellungen nicht an', async () => {
    const app = await signedIn();
    app.saveWeeklyGoal(5);
    const [edit] = JSON.parse(mockDisk.get('edits:anna')!);
    for (const x of [edit.item, edit.base]) delete x.weeklyGoal;
    edit.item.exerciseFlags = { e1: { archived: true } };
    mockDisk.set('edits:anna', JSON.stringify([edit]));
    const next = boot();
    expect(next.fullLibrary(next.getState()).profile.settings.weeklyGoal).toBe(3);
    const before = structuredClone(profile().settings);
    await next.syncNow();
    expect(profile()).toMatchObject({ settings: before, exercise_flags: { e1: { archived: true } } });
    expect(profile().settings).toEqual(before);
  });
});

describe('Messungen', () => {
  it('eintragen, ändern und löschen', async () => {
    const app = await signedIn();
    const row = () => mockDb.tables.measurements.find((x) => x.id === 'm');
    app.saveMeasurement(null, { date: 2000, weight: 79, bf: null, note: null });
    app.saveMeasurement(app.getState().library.measurements![0], { date: 1000, weight: 80.25, bf: 19, note: 'früh' });
    await app.syncNow();
    expect(mockDb.tables.measurements).toHaveLength(2);
    expect(mockDb.tables.measurements[1]).toMatchObject({ user_id: 'anna', date: 2000, weight: 79, bf: null, note: null });
    expect(row()).toMatchObject({ weight: 80.25, bf: 19, spaeter: 'x' });
    expect(mockDb.calls.find((c) => c.op === 'update')!.values).toEqual({ bf: 19, updated_at: expect.any(Number) });
    app.deleteItem('measurements', 'm');
    expect(measurementsOf(app.fullLibrary(app.getState()))).toHaveLength(1);
    await app.syncNow();
    expect(row()).toBeUndefined();
    expect(app.getState()).toMatchObject({ edits: [], sync: 'idle' });
  });
  it('dort geändert und hier gelöscht: bleibt', async () => {
    const app = await signedIn();
    app.deleteItem('measurements', 'm');
    Object.assign(mockDb.tables.measurements[0], { weight: 81, updated_at: Date.now() + 5000 });
    await app.syncNow();
    expect(app.getState().library.measurements).toMatchObject([{ id: 'm', weight: 81 }]);
  });
  it('zwei Geräte am selben Tag: beide Messungen bleiben', async () => {
    const [a, b] = [await signedIn(), await signedIn()];
    a.saveMeasurement(null, { date: NOW, weight: 80 });
    b.saveMeasurement(null, { date: NOW, weight: 80.5 });
    await a.syncNow();
    await b.syncNow();
    expect(mockDb.tables.measurements).toHaveLength(3);
  });
  it('eine Kontokopie ohne Messungen gilt als noch nicht geladen, das Training startet trotzdem', async () => {
    await signedIn();
    const copy = JSON.parse(mockDisk.get('library:anna')!);
    delete copy.measurements;
    mockDisk.set('library:anna', JSON.stringify(copy));
    const app = boot();
    expect(app.isReady(app.getState())).toBe(true);
    expect(app.measurementsReady(app.getState())).toBe(false);
    app.saveMeasurement(null, { date: 2000, weight: 79 });
    await app.syncNow();
    expect(app.measurementsReady(app.getState())).toBe(true);
    expect(app.getState().library.measurements).toHaveLength(2);
  });
  it('ohne Konto eingetragen und dann übernommen, das Ziel nur, wenn das Konto keins hat', async () => {
    for (const [goal, expected] of [[undefined, 5], [2, 2]] as const) {
      mockDisk.clear();
      mockDb.tables.measurements = [];
      profile().settings = { theme: 'light', ...(goal && { weeklyGoal: goal }) };
      const app = boot();
      app.saveMeasurement(null, { date: 2000, weight: 79 });
      app.saveWeeklyGoal(5);
      await app.signIn('a', 'b');
      await app.syncNow();
      expect(app.getState().guestWaiting).toBe(1);
      app.adoptGuest();
      await app.syncNow();
      expect(mockDb.tables.measurements).toMatchObject([{ user_id: 'anna', date: 2000, weight: 79 }]);
      expect(profile().settings).toEqual({ theme: 'light', weeklyGoal: expected });
    }
  });
});

describe('Sonderfälle', () => {
  it('was ein anderes Gerät bei offenem Formular ändert, bleibt', async () => {
    const app = await signedIn();
    const opened = app.getState().library.measurements![0];
    Object.assign(mockDb.tables.measurements[0], { weight: 85, updated_at: 500 });
    await app.syncNow();
    app.saveMeasurement(opened, { date: 1000, weight: 80.25, bf: 18, note: 'neu' });
    await app.syncNow();
    expect(mockDb.tables.measurements[0]).toMatchObject({ weight: 85, bf: 18, note: 'neu' });
  });
  it('bricht der Abgleich vor dem ersten Laden ab, sieht eine neue Messung nicht nach dem ganzen Verlauf aus', () => {
    const lib = { ...library(), measurements: undefined };
    expect(withSaved(lib, 'measurements', 'n', { id: 'n', date: 1, weight: 80 }).measurements).toBeUndefined();
  });
  it('mehrere am selben Mittag: die zuletzt eingetragene steht oben', () => {
    const list = [{ ...at(1, 80, 'a'), updated_at: 1 }, { ...at(1, 81, 'z'), updated_at: 2 }];
    expect(measurementsOf(library({ measurements: list }))[0].id).toBe('z');
  });

  /** Eine wartende Änderung aus der App-Version, die das Wochenziel noch nicht kannte */
  async function withOldEdit() {
    const app = await signedIn();
    app.exerciseActions.setArchived('e1', true);
    const [edit] = JSON.parse(mockDisk.get('edits:anna')!);
    for (const x of [edit.item, edit.base]) delete x.weeklyGoal;
    mockDisk.set('edits:anna', JSON.stringify([edit]));
    return boot();
  }
  it('alte Änderung wartet: Das Ziel aus der Web-App wird nicht zurückgesetzt', async () => {
    const app = await withOldEdit();
    Object.assign(profile(), { updated_at: Date.now() - 1000, settings: { ...profile().settings, weeklyGoal: 4 } });
    app.exerciseActions.setArchived('e2', true);
    await app.syncNow();
    expect(profile().settings.weeklyGoal).toBe(4);
    expect(profile().exercise_flags).toEqual({ e1: { archived: true }, e2: { archived: true } });
  });
  it('alte Änderung ist gerade unterwegs: Das Ziel aus der Web-App bleibt', async () => {
    const app = await withOldEdit();
    Object.assign(profile(), { updated_at: Date.now() - 1000, settings: { ...profile().settings, weeklyGoal: 4 } });
    mockDb.hooks.before = () => {
      mockDb.hooks.before = undefined;
      app.exerciseActions.setArchived('e2', true);
    };
    await app.syncNow();
    await app.syncNow();
    expect(profile().settings.weeklyGoal).toBe(4);
    expect(profile().exercise_flags).toEqual({ e1: { archived: true }, e2: { archived: true } });
  });
  it('alte Änderung wartet: Das hier gesetzte Ziel geht nicht verloren', async () => {
    const app = await withOldEdit();
    app.saveWeeklyGoal(5);
    profile().updated_at = Date.now() + 5000;
    await app.syncNow();
    expect(profile().settings.weeklyGoal).toBe(5);
  });
});
