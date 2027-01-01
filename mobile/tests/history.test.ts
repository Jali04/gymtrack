// Gespeicherte Trainings ändern, löschen und zurückholen.
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { addedWorkout } from '../src/core/past';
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

it('Dauer ändern schreibt nur das Ende, dieselbe oder keine Zahl nichts', async () => {
  mockDb.tables.workouts[0].end_time = T + 3_610_000;
  const app = await signedIn();
  app.pastActions.open('w1');
  for (const text of ['', '0', '1441', '1,5', 'x', '60']) {
    app.pastActions.setMinutes(text);
    expect(app.pastActions.changed()).toBe(false);
  }
  app.pastActions.setMinutes('75');
  app.pastActions.save();
  await app.syncNow();
  const [update] = mockDb.calls.filter((c) => c.table === 'workouts' && c.op === 'update');
  expect(update.values).toEqual({ end_time: T + 75 * 60_000, updated_at: expect.any(Number) });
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

const weightOf = (id = 'w1') => row(id)?.exercises[0].sets[0].weight;
const web = (at: number, weight: number) => Object.assign(row('w1')!, { updated_at: at, exercises: [bench(weight)], notes: 'web' });

it('Rückgängig nach abgelehntem Löschen lässt den Stand aus der Web-App stehen', async () => {
  const app = await signedIn();
  web(Date.now() + 5, 99);
  app.pastActions.remove('w1');
  await app.syncNow();
  expect(shown(app).find((x) => x.id === 'w1')?.notes).toBe('web');
  app.pastActions.undo();
  await app.syncNow();
  expect([weightOf(), row('w1')!.notes]).toEqual([99, 'web']);
});

it('löschen und gleich zurückholen überschreibt nichts Neueres', async () => {
  const app = await signedIn();
  web(Date.now() + 5000, 99);
  app.pastActions.remove('w1');
  app.pastActions.undo();
  await app.syncNow();
  expect([weightOf(), row('w1')!.notes]).toEqual([99, 'web']);
});

it('zurückholen, während das Löschen läuft, überschreibt nichts Neueres', async () => {
  const app = await signedIn();
  web(Date.now() + 5000, 99);
  app.pastActions.remove('w1');
  const p = app.syncNow();
  const real = mockDb.client.from; let done = false;
  mockDb.client.from = (t: string) => { const q = real(t); if (t === 'workouts' && !done) { const m = q.maybeSingle; q.maybeSingle = async () => { const r = await m(); if (!done) { done = true;
  app.pastActions.undo(); } return r; }; } return q; };
  await p;
  await app.syncNow();
  expect(done).toBe(true);
  expect([weightOf(), row('w1')!.notes]).toEqual([99, 'web']);
});

it('Rückgängig holt nichts zurück, was die Web-App gelöscht hat', async () => {
  const app = await signedIn();
  change(app, 'w1', 85);
  await app.syncNow();
  await mockDb.client.from('workouts').delete().eq('id', 'w1').select('id');
  await app.syncNow();
  expect(shown(app).length).toBe(1);
  app.pastActions.undo();
  await app.syncNow();
  expect(row('w1')).toBeUndefined();
});

it('Absturz beim Löschen: Das Training kommt nicht wieder', async () => {
  const app = await signedIn();
  app.setLocalWorkouts([past('neu', { updated_at: T + 5 })]);
  app.pastActions.remove('neu');
  let snap: [string, string][] | null = null;
  const set = mockDisk.set.bind(mockDisk), del = mockDisk.delete.bind(mockDisk);
  mockDisk.delete = (k: string) => { const r = del(k); if (k === 'edits:anna' && !snap) snap = [...mockDisk]; return r; };
  await app.syncNow();
  mockDisk.delete = del;
  expect(snap).toBeTruthy();
  mockDisk.clear(); snap!.forEach(([k, v]) => set(k, v));
  const again = boot();
  await again.syncNow();
  expect(row('neu')).toBeUndefined();
});

it('Uhr geht nach: ändern, währenddessen löschen, zurückholen', async () => {
  const app = await signedIn();
  row('w1')!.updated_at = Date.now() + 600000;
  row('w1')!.notes = 'web';
  change(app, 'w1', 85);
  let once = false;
  mockDb.hooks.before = (op) => { if (op === 'update' && !once) { once = true;
  app.pastActions.remove('w1'); } };
  await app.syncNow();
  await app.syncNow();
  expect(row('w1')).toBeUndefined();
  app.pastActions.undo();
  await app.syncNow();
  expect(row('w1')).toBeTruthy();
});

it('Änderungen an verschiedenen Übungen bleiben beide', async () => {
  const app = await signedIn();
  const r = row('w1')!; r.updated_at = Date.now() - 1000; r.exercises[1].sets[0].weight = 120;
  await new Promise((x) => setTimeout(x, 5));
  change(app, 'w1', 85);
  await app.syncNow();
  expect([weightOf(), row('w1')!.exercises[1].sets[0].weight]).toEqual([85, 120]);
});

it('Antwort auf das Hochladen fehlt, dann löschen', async () => {
  const app = await signedIn();
  app.setLocalWorkouts([past('neu', { updated_at: T + 5 })]);
  mockDb.hooks.loseAnswer = true;
  await app.syncNow();
  expect(row('neu')).toBeTruthy();
  app.pastActions.remove('neu');
  await app.syncNow();
  await app.syncNow();
  expect(row('neu')).toBeUndefined();
  expect(app.getState().localWorkouts).toEqual([]);
  app.pastActions.undo();
  await app.syncNow();
  expect(row('neu')).toBeTruthy();
});

it('Antwort auf das Löschen fehlt, dann zurückholen', async () => {
  const app = await signedIn();
  app.pastActions.remove('w1');
  mockDb.hooks.loseAnswer = true;
  await app.syncNow();
  expect(row('w1')).toBeUndefined();
  app.pastActions.undo();
  await app.syncNow();
  expect(weightOf()).toBe(80);
});

it('während des Hochladens löschen oder ändern', async () => {
  for (const what of ['del', 'edit']) {
    const app = await signedIn();
    app.setLocalWorkouts([past(what, { updated_at: T + 5 })]);
    let once = false;
    mockDb.hooks.before = (op) => { if (op === 'insert' && !once) { once = true; what === 'del' ? app.pastActions.remove(what) : change(app, what, 91); } };
    await app.syncNow();
  await app.syncNow();
    if (what === 'del') expect(row(what)).toBeUndefined(); else expect(weightOf(what)).toBe(91);
  }
});

it('abgelehntes Training ändern und löschen', async () => {
  const app = await signedIn();
  app.setLocalWorkouts([past('neu', { updated_at: T + 5 })]);
  mockDb.hooks.reject = { code: '22P02' };
  await app.syncNow(); change(app, 'neu', 91);
  await app.syncNow();
  expect(shown(app).find((x) => x.id === 'neu')!.exercises[0].sets[0].weight).toBe(91);
  app.pastActions.remove('neu');
  await app.syncNow();
  await app.syncNow();
  expect(shown(app).length).toBe(2);
  expect(app.getState().sync).toBe('idle');
});

describe('alte Daten bleiben, wie sie sind', () => {
  const edit = async (exercises: any[], run: (app: App) => void) => {
    row('w1')!.exercises = exercises;
    const app = await signedIn();
    app.pastActions.open('w1');
    run(app);
    app.pastActions.save();
    await app.syncNow();
    return row('w1')!.exercises;
  };
  it('eine Notiz ändert keine Rekorde und keine Sätze', async () => {
    const sets = [{ type: 'N', weight: 60, reps: 25, pr: true }, { type: 'N', weight: 60, reps: null }];
    const [e] = await edit([bench(0, { sets })], (app) => app.pastActions.setNote(0, 'neu'));
    expect(e).toMatchObject({ note: 'neu' });
    expect(e.sets).toEqual(sets);
  });
  it('Cardio nur mit Tempo bleibt neben einem geänderten Satz', async () => {
    const old = { km: 0, time: '', pace: '5:30' };
    const [e] = await edit([{ exId: 'e9', exType: 'cardio', sets: [old, { km: 5, time: '25:00', pace: '5:00' }] }], (app) => app.pastActions.updateSet(0, 1, { km: 6 }));
    expect(e.sets).toEqual([old, { km: 6, time: '25:00', pace: '5:00' }]);
  });
  it('kein geratener Typ bei gelöschten Übungen, Stoppuhr und Intervalle bleiben', async () => {
    const gone = { exId: 'weg', sets: [{ km: 5, time: '25:00' }], timerSec: 90, hiitSets: [{ rounds: 3 }] };
    const [e] = await edit([gone], (app) => app.pastActions.setNote(0, 'x'));
    expect(e).toEqual({ ...gone, note: 'x' });
  });
  it('ein Supersatz mit nur noch einer Übung ist keiner mehr', async () => {
    const out = await edit([bench(80, { supersetGroup: 'a' }), { exId: 'e2', exType: 'strength', sets: [{ weight: 9, reps: 9 }], supersetGroup: 'a' }],
      (app) => app.pastActions.removeSet(1, 0));
    expect(out).toHaveLength(1);
    expect(out[0]).not.toHaveProperty('supersetGroup');
  });
});

it('beim Abmelden bleibt nichts zum Bearbeiten oder Zurückholen übrig', async () => {
  const app = await signedIn();
  app.pastActions.open('w1');
  app.pastActions.remove('w0');
  app.switchScope('guest');
  expect(app.getState()).toMatchObject({ past: null, pastBase: null, pastUndo: null });
});

it('eine Notiz an einer leer gespeicherten Übung bleibt, eine neue leere Übung nicht', async () => {
  mockDb.tables.workouts = [fromWorkout(past('w', { exercises: [bench(80), { exId: 'e9', exType: 'cardio', sets: [] }] }), 'anna')];
  const app = await signedIn();
  app.pastActions.open('w');
  app.pastActions.setNote(1, 'Knie');
  app.pastActions.save();
  await app.syncNow();
  expect(row('w')!.exercises).toMatchObject([{ exId: 'e1' }, { exId: 'e9', note: 'Knie', sets: [] }]);
});

it('Rückgängig nach verlorener Antwort nimmt auch den angekommenen Satz zurück', async () => {
  mockDb.tables.workouts = [fromWorkout(past('w'), 'anna')];
  const app = await signedIn();
  change(app, 'w', 90);
  mockDb.hooks.loseAnswer = true;
  await app.syncNow();
  expect(row('w')!.exercises[0].sets[0].weight).toBe(90);
  const web = JSON.parse(JSON.stringify(row('w')!.exercises));
  web[1].sets[0].reps = 6;
  Object.assign(row('w')!, { exercises: web, updated_at: row('w')!.updated_at + 1 });
  await new Promise((done) => setTimeout(done, 5));
  app.pastActions.undo();
  await app.syncNow();
  expect(row('w')!.exercises).toMatchObject([{ sets: [{ weight: 80 }] }, { sets: [{ reps: 6 }] }]);
});

it('erkennt das eine eben eingetragene Training, aber nichts Hochgeladenes und keine ganze Übernahme', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, startTime: 1, exercises: [] }) as unknown as Workout);
  expect(addedWorkout([a], [a, b])).toBe(b);
  expect(addedWorkout([a, b], [a])).toBeNull();
  expect(addedWorkout([a], [{ ...a }])).toBeNull();
  expect(addedWorkout([], [a, b, c])).toBeNull();
});
