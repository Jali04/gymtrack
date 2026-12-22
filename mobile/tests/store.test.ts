// Ablauf mit echtem Speicher-Code und einer nachgebauten Datenbank.
import type { Workout } from '../src/core/types';
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';

const mockDisk = new Map<string, string>();
const mockCalls: { table: string; op: string; rows?: any[]; options?: any }[] = [];
let mockTables: Record<string, any[]> = {};
let mockUser: any = null;
let mockFail: { upsert?: any; select?: any; getUser?: any } = {};

jest.mock('../src/lib/kv', () => ({
  kv: {
    get: (k: string) => mockDisk.get(k) ?? null,
    set: (k: string, v: string) => void mockDisk.set(k, v),
    remove: (k: string) => void mockDisk.delete(k),
  },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/supabase', () => {
  const from = (table: string) => {
    const result = async () => {
      mockCalls.push({ table, op: 'select' });
      return mockFail.select ? { data: null, error: mockFail.select } : { data: mockTables[table] ?? [], error: null };
    };
    const query: any = {
      select: () => query,
      eq: () => query,
      order: () => query,
      range: async (a: number, b: number) => {
        const r = await result();
        return r.data ? { ...r, data: r.data.slice(a, b + 1) } : r;
      },
      maybeSingle: async () => {
        const r = await result();
        return r.data ? { ...r, data: r.data[0] ?? null } : r;
      },
      upsert: async (rows: any[], options: any) => {
        mockCalls.push({ table, op: 'upsert', rows, options });
        if (mockFail.upsert) return { error: mockFail.upsert };
        const bad = rows.some((r) => r.id === 'bad');
        if (bad) return { error: { code: '23502' } };
        const known = new Set((mockTables[table] ??= []).map((r) => r.id));
        mockTables[table].push(...rows.filter((r) => !known.has(r.id)));
        return { error: null };
      },
    };
    return query;
  };
  return {
    supabase: {
      from,
      auth: {
        getUser: async () => (mockFail.getUser ? { data: {}, error: mockFail.getUser } : { data: { user: mockUser }, error: null }),
        signInWithPassword: async () => ({ data: { user: mockUser }, error: null }),
        signOut: async () => ({}),
        updateUser: jest.fn(async ({ data }: any) => {
          mockUser = { ...mockUser, user_metadata: data };
          return { error: null };
        }),
      },
    },
  };
});

const consent = { consent_health_version: HEALTH_CONSENT_VERSION, age_confirmed_18: true };
const user = (id: string, metadata: object = consent) => ({ id, email: `${id}@example.com`, user_metadata: metadata });
const upserts = () => mockCalls.filter((c) => c.op === 'upsert');

function boot() {
  jest.resetModules();
  const store = require('../src/state/store') as typeof import('../src/state/store');
  const account = require('../src/state/account') as typeof import('../src/state/account');
  return { ...store, ...account };
}

/** Startet ein freies Training mit einem Satz Bankdrücken und beendet es. */
function train(app: ReturnType<typeof boot>, id: string): Workout {
  app.workoutActions.start({ id, date: Date.now(), startTime: Date.now(), exercises: [{ exId: 'e1', sets: [] }] });
  app.workoutActions.completeSet(0, 0, { type: 'N', weight: 80, reps: 8, done: false });
  return app.workoutActions.finish(true)!;
}

beforeEach(() => {
  mockDisk.clear();
  mockCalls.length = 0;
  mockTables = {};
  mockUser = user('anna');
  mockFail = {};
});

it('das laufende Training und die Pause überleben einen Neustart', () => {
  const app = boot();
  app.workoutActions.start({ id: 'x', date: 1, startTime: Date.now(), exercises: [{ exId: 'e1', sets: [] }] });
  app.workoutActions.updateSet(0, 0, { weight: 80 });
  app.workoutActions.completeSet(0, 0, { type: 'N', weight: 80, reps: 8 });
  const again = boot().getState();
  expect(again.current?.exercises[0].sets[0]).toMatchObject({ weight: 80, reps: 8, done: true });
  expect(again.rest).not.toBeNull();
});

it('ein laufendes Training wird nie ersetzt', () => {
  const app = boot();
  app.workoutActions.start({ id: 'x', date: 1, startTime: 1, exercises: [] });
  app.workoutActions.start({ id: 'y', date: 1, startTime: 1, exercises: [] });
  expect(app.getState().current?.id).toBe('x');
});

it('ohne Konto geht nichts an die Datenbank', async () => {
  const app = boot();
  train(app, 'x');
  await app.syncNow();
  expect(mockCalls).toEqual([]);
  expect(boot().getState().localWorkouts.map((w) => w.id)).toEqual(['x']);
});

it('ohne Einwilligung wird weder gelesen noch geschrieben', async () => {
  mockUser = user('anna', {});
  const app = boot();
  expect(await app.signIn('a@example.com', 'x')).toEqual({ ok: true, needsConsent: true });
  await app.syncNow();
  expect(mockCalls).toEqual([]);
  expect(app.getState().sync).toBe('consent');
  await app.giveConsent();
  await app.syncNow();
  expect(app.getState()).toMatchObject({ sync: 'idle', lastSync: expect.any(Number) });
});

it('vor dem ersten Abgleich lässt sich im Konto nichts starten', async () => {
  mockFail.select = { message: 'offline' };
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  app.workoutActions.start({ id: 'x', date: 1, startTime: 1, exercises: [] });
  expect(app.getState()).toMatchObject({ current: null, sync: 'failed' });
});

it('schreibt nur neue Trainings, ändert keine vorhandenen und fasst sonst nichts an', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  train(app, 'x');
  await app.syncNow();
  expect(upserts()).toHaveLength(1);
  expect(upserts()[0]).toMatchObject({
    table: 'workouts',
    rows: [{ id: 'x', user_id: 'anna', domain: 'gym', exercises: [{ exId: 'e1', exType: 'strength', sets: [{ weight: 80 }] }] }],
    options: { onConflict: 'id,user_id', ignoreDuplicates: true },
  });
  expect(app.getState().localWorkouts).toEqual([]);
  expect(app.getState().library.workouts.map((w) => w.id)).toEqual(['x']);
});

it('ein im Konto gelöschtes Training kommt nicht zurück', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  train(app, 'x');
  mockFail.select = { message: 'Verbindung weg, nachdem hochgeladen wurde' };
  await app.syncNow();
  expect(app.getState().library.workouts.map((w) => w.id)).toEqual(['x']); // bleibt sichtbar
  mockFail = {};
  mockTables.workouts = [];
  await app.syncNow();
  expect(upserts()).toHaveLength(1);
  expect(app.getState().library.workouts).toEqual([]);
});

it('offline bleibt alles auf dem Gerät und wird später hochgeladen', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  mockFail.upsert = { message: 'network' };
  train(app, 'x');
  await app.syncNow();
  expect(app.getState()).toMatchObject({ sync: 'failed', localWorkouts: [{ id: 'x' }] });
  mockFail = {};
  await app.syncNow();
  expect(mockTables.workouts.map((r) => r.id)).toEqual(['x']);
});

it('ein abgelehntes Training hält die anderen nicht auf', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  mockFail.getUser = { message: 'offline' };
  train(app, 'bad');
  train(app, 'good');
  await app.syncNow();
  mockFail = {};
  await app.syncNow();
  expect(mockTables.workouts.map((r) => r.id)).toEqual(['good']);
  expect(app.getState()).toMatchObject({ sync: 'failed', localWorkouts: [{ id: 'bad' }] });
});

it('Konten auf einem Gerät bleiben getrennt', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  mockFail.getUser = { message: 'offline' };
  train(app, 'von-anna');
  await app.syncNow();
  await app.signOut();
  expect(app.getState().library.workouts).toEqual([]);

  mockFail = {};
  mockUser = user('ben');
  await app.signIn('c', 'd');
  await app.syncNow();
  expect(upserts()).toEqual([]);

  await app.signOut();
  mockUser = user('anna');
  await app.signIn('a', 'b');
  await app.syncNow();
  expect(upserts()[0].rows).toMatchObject([{ id: 'von-anna', user_id: 'anna' }]);
});

it('Trainings ohne Konto gehen nur auf Wunsch ins Konto', async () => {
  const app = boot();
  train(app, 'gast');
  mockTables.exercises = [{ id: 'e1', name: 'Schrägbank', category: '' }];
  await app.signIn('a', 'b');
  await app.syncNow();
  expect(upserts()).toEqual([]);
  app.adoptGuestWorkouts();
  await app.syncNow();
  expect(upserts()[0].rows![0].exercises[0]).toMatchObject({ isCustom: true, customName: 'Bankdrücken' });
  expect(app.guestWorkouts()).toEqual([]);
});

it('liest auch mehr als 1000 Trainings', async () => {
  mockTables.workouts = Array.from({ length: 1500 }, (_, i) => ({ id: `w${i}`, start_time: i + 1, date: i + 1, exercises: [] }));
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  expect(app.getState().library.workouts).toHaveLength(1500);
});

it('unlesbare Daten auf dem Gerät werden beiseitegelegt, nicht überschrieben', () => {
  mockDisk.set('local:guest', '{kaputt');
  const app = boot();
  train(app, 'x');
  expect(mockDisk.get('broken:local:guest')).toBe('{kaputt');
});
