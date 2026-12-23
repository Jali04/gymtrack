// Gespeicherte Trainings ändern, löschen und zurückholen.
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { fromWorkout } from '../src/core/rows';
import type { Workout } from '../src/core/types';
import { fakeDb } from './fake-db';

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

const DAY = 86_400_000;
const T = Date.now() - 10 * DAY;
const bench = (weight: number, more: object = {}) => ({ exId: 'e1', exType: 'strength' as const, exName: 'Bankdrücken', sets: [{ type: 'N' as const, weight, reps: 8, done: true }], ...more });
const past = (id: string, over: Partial<Workout> = {}): Workout => ({
  id, date: T, startTime: T, endTime: T + 3_600_000, exercises: [bench(80, { fremd: 'bleibt' }), { exId: 'e2', exType: 'strength', sets: [{ weight: 100, reps: 5 }] }],
  templateId: null, templateName: null, notes: null, domain: 'gym', updated_at: T, ...over,
});
const rows = () => mockDb.tables.workouts;
const row = (id: string) => rows().find((r) => r.id === id);
const shown = (app: App) => app.fullLibrary(app.getState()).workouts;
const change = (app: App, id: string, weight: number) => {
  app.pastActions.open(id);
  app.pastActions.updateSet(0, 0, { weight });
  app.pastActions.save();
};

beforeEach(() => {
  mockDisk.clear();
  mockUser = { id: 'anna', email: 'a@example.com', user_metadata: { age_confirmed_18: true, consent_health_version: HEALTH_CONSENT_VERSION } };
  mockDb = fakeDb({
    profiles: [{ id: 'anna', settings: {}, updated_at: 1 }],
    workouts: [fromWorkout(past('w1'), 'anna'), fromWorkout(past('w0', { date: T - DAY, startTime: T - DAY, exercises: [bench(70)] }), 'anna')],
  });
});

it('schreibt nur die geänderten Übungen und lässt fremde Felder stehen', async () => {
  const app = await signedIn();
  change(app, 'w1', 85);
  expect(app.pendingEdits(app.getState())).toBe(1);
  await app.syncNow();
  const update = mockDb.calls.filter((c) => c.table === 'workouts' && c.op === 'update');
  expect(update).toHaveLength(1);
  expect(Object.keys(update[0].values).sort()).toEqual(['exercises', 'updated_at']);
  expect(row('w1')!.exercises[0]).toMatchObject({ fremd: 'bleibt', sets: [{ weight: 85, reps: 8, pr: true }] });
  expect(row('w1')!.exercises[1]).toEqual({ exId: 'e2', exType: 'strength', sets: [{ weight: 100, reps: 5 }] });
  expect(JSON.stringify(row('w1'))).not.toContain('"key"');
  expect(app.getState().edits).toEqual([]);
});

it('ohne Änderung wird nichts geschrieben', async () => {
  const app = await signedIn();
  app.pastActions.open('w1');
  app.pastActions.addSet(0, 'strength');
  expect(app.pastActions.changed()).toBe(false);
  app.pastActions.save();
  expect(app.getState()).toMatchObject({ edits: [], pastUndo: null });
});

it('Übungen dazu und weg, leere fallen weg', async () => {
  const app = await signedIn();
  app.pastActions.open('w1');
  app.pastActions.addExercises([{ exId: 'e3', sets: [] }, { exId: 'e2', sets: [] }]);
  app.pastActions.updateSet(2, 0, { weight: 40, reps: 10 });
  app.pastActions.removeExercise(1);
  app.pastActions.save();
  await app.syncNow();
  expect(row('w1')!.exercises.map((e: any) => e.exId)).toEqual(['e1', 'e3']);
});

it('Änderung zurücknehmen, vor und nach dem Hochladen', async () => {
  const app = await signedIn();
  change(app, 'w1', 85);
  app.pastActions.undo();
  await app.syncNow();
  expect(row('w1')!.exercises[0].sets[0].weight).toBe(80);
  change(app, 'w1', 90);
  await app.syncNow();
  expect(row('w1')!.exercises[0].sets[0].weight).toBe(90);
  app.pastActions.undo();
  await app.syncNow();
  expect(row('w1')!.exercises[0]).toEqual(past('w1').exercises[0]);
});

it('löschen und zurückholen, auch wenn die Uhr nachgeht', async () => {
  rows()[0].updated_at = Date.now() + DAY;
  const app = await signedIn();
  app.pastActions.remove('w1');
  expect(shown(app).map((w) => w.id)).toEqual(['w0']);
  await app.syncNow();
  expect(rows().map((r) => r.id)).toEqual(['w0']);
  app.pastActions.undo();
  expect(shown(app).map((w) => w.id)).toEqual(['w1', 'w0']);
  await app.syncNow();
  expect(row('w1')!.exercises).toEqual(past('w1').exercises);
  expect(shown(app).map((w) => w.id)).toEqual(['w1', 'w0']);
});

it('woanders später geändert: Das Training bleibt', async () => {
  const app = await signedIn();
  row('w1')!.updated_at = Date.now() + 5;
  row('w1')!.notes = 'im Web ergänzt';
  app.pastActions.remove('w1');
  await app.syncNow();
  expect(shown(app).find((w) => w.id === 'w1')?.notes).toBe('im Web ergänzt');
});

describe('noch nicht hochgeladen', () => {
  async function offline() {
    const app = await signedIn();
    mockDb.hooks.offline = true;
    app.setLocalWorkouts([past('neu', { updated_at: T + 5 })]);
    await app.syncNow();
    return app;
  }
  it('geändert: Im Konto landet der neue Stand', async () => {
    const app = await offline();
    change(app, 'neu', 95);
    expect(app.pendingEdits(app.getState())).toBe(0);
    mockDb.hooks.offline = false;
    await app.syncNow();
    expect(row('neu')!.exercises[0].sets[0].weight).toBe(95);
    expect(app.getState()).toMatchObject({ localWorkouts: [], edits: [], sync: 'idle' });
  });
  it('gelöscht: Es verlässt das Gerät nicht', async () => {
    const app = await offline();
    app.pastActions.remove('neu');
    mockDb.hooks.offline = false;
    mockDb.calls.length = 0;
    await app.syncNow();
    await app.syncNow();
    expect(mockDb.calls).toEqual([]);
    expect(app.getState()).toMatchObject({ localWorkouts: [], edits: [], sync: 'idle' });
    app.pastActions.undo();
    await app.syncNow();
    expect(row('neu')).toBeTruthy();
  });
});

it('ohne Konto: ändern, löschen, zurückholen', () => {
  mockDisk.set('local:guest', JSON.stringify([past('w1')]));
  const app = boot();
  change(app, 'w1', 85);
  expect(shown(app)[0].exercises[0].sets[0].weight).toBe(85);
  app.pastActions.undo();
  expect(shown(app)[0].exercises[0].sets[0].weight).toBe(80);
  app.pastActions.remove('w1');
  expect(boot().getState().localWorkouts).toEqual([]);
  app.pastActions.undo();
  expect(app.getState()).toMatchObject({ localWorkouts: [{ id: 'w1' }], edits: [] });
});

it('erst das Training, dann die Übung darin löschen', async () => {
  mockDb.tables.exercises = [{ id: 'eigen', user_id: 'anna', name: 'Eigene', category: 'Brust', domain: 'gym', updated_at: 1 }];
  rows().push(fromWorkout(past('w2', { exercises: [{ exId: 'eigen', sets: [{ weight: 5, reps: 5 }] }] }), 'anna'));
  const app = await signedIn();
  app.pastActions.remove('w2');
  app.exerciseActions.remove('eigen');
  await app.syncNow();
  expect(mockDb.tables.exercises).toEqual([]);
});
