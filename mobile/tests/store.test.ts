// Ablauf mit echtem Speicher-Code und einer nachgebauten Datenbank.
import type { Workout, WorkoutSet } from '../src/core/types';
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
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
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
  mockTables = { profiles: [{ settings: {} }] };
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

/** Bankdrücken 80×8 beim letzten Mal, heute dieselbe Übung offen. */
function withHistory(daysAgo = 3) {
  const at = Date.now() - daysAgo * 86_400_000;
  mockDisk.set('local:guest', JSON.stringify([
    { id: 'alt', date: at, startTime: at, exercises: [{ exId: 'e1', exType: 'strength', sets: [{ type: 'N', weight: 80, reps: 8, done: true }] }] },
  ]));
  const app = boot();
  app.workoutActions.start({ id: 'x', date: Date.now(), startTime: Date.now(), exercises: [{ exId: 'e1', sets: [] }] });
  const sets = () => app.getState().current!.exercises[0].sets;
  return { app, sets, ...app.workoutActions };
}

it('Abhaken über der Tastatur nimmt, was gerade getippt wurde', () => {
  const { inputRegistry } = require('../src/features/input-registry') as typeof import('../src/features/input-registry');
  const { sets, updateSet, checkSet } = withHistory();
  inputRegistry.focused({ entry: 0, index: 0, column: 0 });
  updateSet(0, 0, { weight: 90 });
  inputRegistry.focused({ entry: 0, index: 0, column: 1 });
  updateSet(0, 0, { reps: 5 });
  inputRegistry.check((entry, index) => checkSet(entry, index));
  expect(sets()[0]).toMatchObject({ weight: 90, reps: 5, done: true });
});

it('leere Felder übernehmen die Werte vom letzten Mal, aber keine alten', () => {
  const fresh = withHistory();
  fresh.checkSet(0, 0);
  expect(fresh.sets()[0]).toMatchObject({ weight: 80, reps: 8, done: true });

  mockDisk.clear();
  const eased = withHistory(40);
  expect(eased.checkSet(0, 0)).toMatchObject({ kind: 'done' });
  expect(eased.sets()[0]).toMatchObject({ weight: 52.5, reps: 8 });

  mockDisk.clear();
  const old = withHistory(200);
  expect(old.checkSet(0, 0)).toEqual({ kind: 'empty', reason: 'easeInFill' });
  old.updateSet(0, 0, { reps: 8 }); // die graue 80 steht noch da
  expect(old.checkSet(0, 0)).toEqual({ kind: 'empty', reason: 'easeInFill' });
  old.updateSet(0, 0, { weight: 0 });
  expect(old.checkSet(0, 0)).toMatchObject({ kind: 'done' });
});

it('Löschen trifft genau einen Satz und lässt sich zurücknehmen', () => {
  const { app, sets, addSet, updateSet, removeSet, restoreSet } = withHistory();
  addSet(0, 'strength');
  updateSet(0, 0, { weight: 111 });
  const [first, second] = sets();
  const entryKey = app.getState().current!.exercises[0].key;
  expect(first.key).not.toBe(second.key);
  removeSet(0, 0);
  expect(sets()).toEqual([second]);
  restoreSet(entryKey, 0, first);
  expect(sets()).toEqual([first, second]);
  restoreSet('gelöschte Übung', 0, first);
  expect(sets()).toEqual([first, second]);
});

it('geänderte Werte verlieren den Rekord, geleerte den Haken', () => {
  const { sets, updateSet, checkSet, settleSet } = withHistory();
  updateSet(0, 0, { weight: 825 });
  checkSet(0, 0);
  expect(sets()[0].pr).toBe(true);
  updateSet(0, 0, { rpe: 8 });
  expect(sets()[0].pr).toBe(true);
  updateSet(0, 0, { weight: 70 });
  expect(sets()[0]).not.toHaveProperty('pr');
  expect(sets()[0].done).toBe(true);
  updateSet(0, 0, { reps: null });
  expect(sets()[0].done).toBe(true); // noch beim Tippen
  settleSet(0, 0);
  expect(sets()[0].done).toBe(false);
});

it('ein korrigierter Rekord bleibt einer, sobald das Feld verlassen ist', () => {
  const { sets, updateSet, checkSet, settleSet } = withHistory();
  updateSet(0, 0, { weight: 85 });
  checkSet(0, 0);
  updateSet(0, 0, { weight: 87.5 });
  expect(sets()[0]).not.toHaveProperty('pr');
  settleSet(0, 0);
  expect(sets()[0].pr).toBe(true);
  updateSet(0, 0, { weight: 70 });
  settleSet(0, 0);
  expect(sets()[0]).not.toHaveProperty('pr');
});

it('Dropsatz kommt vor dem Supersatz-Partner und ohne Pause', () => {
  const app = boot();
  const { start, addSet, updateSet, completeSet } = app.workoutActions;
  start({ id: 'x', date: 1, startTime: Date.now(), exercises: [{ exId: 'e1', sets: [], supersetGroup: 'a' }, { exId: 'e2', sets: [], supersetGroup: 'a' }] });
  addSet(0, 'strength');
  updateSet(0, 1, { type: 'D' });
  expect(completeSet(0, 0, { type: 'N', weight: 80, reps: 8 })).toMatchObject({ next: null });
  expect(app.getState().rest).toBeNull();
  expect(completeSet(0, 1, { type: 'D', weight: 60, reps: 8 })).toMatchObject({ next: 'Kniebeugen' });
});

it('gespeicherte Trainings enthalten keine Hilfskennungen', () => {
  const { app, checkSet } = withHistory();
  checkSet(0, 0);
  const done = app.workoutActions.finish(true)!;
  expect(JSON.stringify(done)).not.toContain('"key"');
});

it('endet die App genau beim Beenden, läuft das Training danach nicht doppelt', () => {
  const app = boot();
  train(app, 'x');
  mockDisk.set('current:guest', JSON.stringify(app.getState().localWorkouts[0]));
  expect(boot().getState()).toMatchObject({ current: null, localWorkouts: [{ id: 'x' }] });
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

it('ein offener Lauf ohne Konto verhindert das Anmelden, sonst wäre er danach unsichtbar', async () => {
  const app = boot();
  mockDisk.set('run:guest', JSON.stringify({ id: 'r', startedAt: 1, segments: [{ from: 1, to: 2 }] }));
  expect(await app.signIn('a', 'b')).toEqual({ ok: false, message: 'finishFirst' });
  expect(mockCalls).toEqual([]);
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

it('läuft die Sitzung unterwegs ab, bleibt der Verlauf stehen', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  train(app, 'x');
  await app.syncNow();
  mockTables = {}; // ohne Sitzung liefert die Datenbank leere Listen
  await app.syncNow();
  expect(app.getState()).toMatchObject({ sync: 'expired', library: { workouts: [{ id: 'x' }] } });
});

it('ohne lesbare Kontokopie startet nichts mit den Standardübungen', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  mockDisk.set('library:anna', '{kaputt');
  const again = boot();
  expect(again.isReady(again.getState())).toBe(false);
});

it('eine neuere Einwilligung aus der Web-App bleibt unverändert', async () => {
  mockUser = user('anna', {});
  const app = boot();
  await app.signIn('a', 'b');
  mockUser = user('anna', { ...consent, consent_health_version: '2027-05-01' });
  expect(await app.giveConsent()).toBe(true);
  expect(mockUser.user_metadata.consent_health_version).toBe('2027-05-01');
});

it('meldet sich jemand anderes an, verschwindet die Kopie des vorigen Kontos', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  mockUser = user('ben');
  await app.signIn('c', 'd');
  await app.syncNow();
  expect(mockDisk.has('library:anna')).toBe(false);
  expect(mockDisk.has('library:ben')).toBe(true);
});

it('vom Profil kommt nur aufs Gerät, was die App braucht', async () => {
  mockTables.profiles = [{ settings: { unit: 'lbs', kcalGoal: 2500 }, week_status: { mode: 'sick', lastPause: {}, absences: [{ id: 'a', mode: 'sick', from: '2026-12-01', to: null }] } }];
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  expect(app.getState().library.profile).toMatchObject({
    settings: { unit: 'lbs' }, weekStatus: { mode: 'sick', absences: [{ mode: 'sick', from: '2026-12-01', to: null }] },
  });
  expect(mockDisk.get('library:anna')).not.toMatch(/kcalGoal/);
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
  app.adoptGuest();
  await app.syncNow();
  expect(upserts()[0].rows![0].exercises[0]).toMatchObject({ exId: expect.not.stringMatching(/^e1$/), exName: 'Bankdrücken' });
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

it('Anstrengung gehört zu genau diesen Werten', () => {
  const { sets, updateSet, checkSet, uncheckSet } = withHistory();
  checkSet(0, 0);
  updateSet(0, 0, { rpe: 7 });
  updateSet(0, 0, { weight: 70 });
  expect(sets()[0].rpe).toBeNull();
  updateSet(0, 0, { rpe: 7 });
  uncheckSet(0, 0);
  expect(sets()[0].rpe).toBeNull();
});

it('Pause: eigene Zeit geht vor und lässt sich zurücknehmen, im Supersatz zählt die längste', () => {
  const app = boot();
  const { start, completeSet, setRest } = app.workoutActions;
  const pause = () => app.getState().rest?.totalSec;
  start({ id: 'x', date: 1, startTime: Date.now(), exercises: [{ exId: 'e1', sets: [], supersetGroup: 'a' }, { exId: 'e6', sets: [], supersetGroup: 'a' }] });
  completeSet(0, 0, { type: 'N', weight: 80, reps: 8 });
  completeSet(1, 0, { type: 'N', weight: 10, reps: 8 });
  expect(pause()).toBe(150);
  setRest(0, 60);
  completeSet(1, 0, { type: 'N', weight: 10, reps: 8 });
  expect(pause()).toBe(90);
  setRest(0, null);
  completeSet(1, 0, { type: 'N', weight: 10, reps: 8 });
  expect(pause()).toBe(150);
  // Jede Zeit auf die Sekunde, nur in den Grenzen des Timers.
  setRest(0, 217);
  completeSet(1, 0, { type: 'N', weight: 10, reps: 8 });
  expect(pause()).toBe(217);
  setRest(0, 5);
  expect(app.getState().current!.exercises[0].restSec).toBe(15);
});

it('Pausentimer aus: keine neue Pause, die laufende endet, und er lässt sich auch gegen die Web-Einstellung einschalten', () => {
  const app = boot();
  const { start, completeSet } = app.workoutActions;
  start({ id: 'x', date: 1, startTime: Date.now(), exercises: [{ exId: 'e1', sets: [] }] });
  completeSet(0, 0, { type: 'N', weight: 80, reps: 8 });
  expect(app.getState().rest).not.toBeNull();
  app.updatePrefs({ restTimer: false });
  expect(app.getState().rest).toBeNull();
  completeSet(0, 1, { type: 'N', weight: 80, reps: 8 });
  expect(app.getState().rest).toBeNull();
  const state = app.getState();
  const web = { ...state, library: { ...state.library, profile: { ...state.library.profile, settings: { restTimer: { enabled: false } } } } };
  expect(app.restEnabledOf({ ...web, prefs: {} })).toBe(false);
  expect(app.restEnabledOf({ ...web, prefs: { restTimer: true } })).toBe(true);
});

it('Mobility startet keine Pause, außer im Supersatz mit einer Kraftübung', () => {
  const app = boot();
  const { start, completeSet, setRest, skipRest, discard } = app.workoutActions;
  const pause = () => app.getState().rest?.totalSec;
  const reps: WorkoutSet = { type: 'N', weight: 0, reps: 8 };
  const drill = { isCustom: true, customName: 'Katze-Kuh', customCategory: 'Mobility', exType: 'strength' as const, sets: [] };
  start({ id: 'x', date: 1, startTime: Date.now(), exercises: [drill] });
  completeSet(0, 0, reps);
  expect(pause()).toBeUndefined();
  setRest(0, 60);
  completeSet(0, 0, reps);
  expect(pause()).toBe(60);
  skipRest();
  discard();
  for (const last of [drill, { exId: 'e10', sets: [] }]) {
    start({ id: 'y', date: 1, startTime: Date.now(), exercises: [{ exId: 'e1', sets: [], supersetGroup: 'a' }, { ...last, supersetGroup: 'a' }] });
    completeSet(0, 0, { ...reps, weight: 80 });
    completeSet(1, 0, last === drill ? reps : { minutes: 1 });
    expect(pause()).toBe(150);
    skipRest();
    discard();
  }
});

it('Zeit im Satz: es läuft nur eine, und Abhaken trägt sie ein', () => {
  const app = boot();
  const { start, startHold, checkSet, addIntervals } = app.workoutActions;
  start({ id: 'x', date: 1, startTime: Date.now(), exercises: [{ exId: 'e10', sets: [] }, { exId: 'e10', sets: [] }] });
  const at = (i: number) => app.getState().current!.exercises[i].sets[0];
  const clock = jest.spyOn(Date, 'now');
  const begin = Date.now();
  startHold(0, 0);
  clock.mockReturnValue(begin + 60_000);
  startHold(1, 0);
  expect(at(0)).toMatchObject({ minutes: 1, done: false });
  expect(at(0)).not.toHaveProperty('holdAt');
  clock.mockReturnValue(begin + 90_000);
  expect(checkSet(1, 0)).toMatchObject({ kind: 'done' });
  expect(at(1)).toMatchObject({ minutes: 0.5, done: true });
  clock.mockRestore();

  addIntervals({ mode: 'tabata', rounds: 8 }, 0);
  addIntervals({ mode: 'tabata', rounds: 4 }, null);
  const entries = app.getState().current!.exercises;
  expect(entries[0].hiitSets).toEqual([{ mode: 'tabata', rounds: 8 }]);
  expect(entries[2]).toMatchObject({ isCustom: true, exType: 'cardio', sets: [], hiitSets: [{ rounds: 4 }] });
});

it('Fehltipp und vergessene Zeit haken nichts ab', () => {
  const app = boot();
  app.workoutActions.start({ id: 'x', date: 1, startTime: Date.now(), exercises: [{ exId: 'e10', sets: [] }] });
  for (const ms of [100, 2 * 3_600_000]) {
    const begin = Date.now();
    app.workoutActions.startHold(0, 0);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(begin + ms);
    expect(app.workoutActions.checkSet(0, 0)).toEqual({ kind: 'empty', reason: 'holdUnclear' });
    clock.mockRestore();
    expect(app.getState().current!.exercises[0].sets[0].done).toBe(false);
  }
});

it('Sperrbildschirm folgt der Pause, auch nach Neustart, Beenden, Verwerfen und Kontowechsel', () => {
  let app = boot();
  const shown = () => require('../src/lib/rest-activity').syncRestActivity;
  const { startRest, shiftRest, skipRest, start, discard, finish } = app.workoutActions;
  const stops = (end: () => void) => {
    startRest(90);
    expect(shown()).toHaveBeenLastCalledWith(app.getState().rest);
    end();
    expect(shown()).toHaveBeenLastCalledWith(null);
  };
  const workout = () => start({ id: 'x', date: 1, startTime: Date.now(), exercises: [{ exId: 'e1', sets: [] }] });
  stops(skipRest);
  workout();
  stops(discard);
  workout();
  stops(() => finish(true));
  stops(() => app.switchScope('anderes-konto'));

  startRest(90);
  shiftRest(15);
  const rest = app.getState().rest;
  expect(shown()).toHaveBeenLastCalledWith(rest);
  app = boot();
  expect(shown()).toHaveBeenLastCalledWith(rest);
});

it('Hell oder Dunkel bleibt nach einem Neustart gewählt, sonst gilt das Design des Handys', () => {
  let store = boot();
  expect(store.appearanceOf(store.getState())).toBe('auto');
  store.updatePrefs({ appearance: 'light' });
  store = boot();
  expect(store.appearanceOf(store.getState())).toBe('light');
  store.updatePrefs({ appearance: undefined });
  store = boot();
  expect(store.appearanceOf(store.getState())).toBe('auto');
  mockDisk.set('prefs', JSON.stringify({ appearance: 'x' }));
  store = boot();
  expect(store.appearanceOf(store.getState())).toBe('auto');
});

it('die Figur der Muskelkarte bleibt gewählt, Unbekanntes zeigt den Mann', () => {
  let store = boot();
  expect(store.figureOf(store.getState())).toBe('male');
  store.updatePrefs({ figure: 'female' });
  store = boot();
  expect(store.figureOf(store.getState())).toBe('female');
  mockDisk.set('prefs', JSON.stringify({ figure: 'x' }));
  store = boot();
  expect(store.figureOf(store.getState())).toBe('male');

  // Nach dem Löschen eines Kontos ist die Wahl weg.
  store.switchScope('anna');
  store.updatePrefs({ figure: 'female' });
  store.forgetScope('anna');
  expect(store.getState().prefs.figure).toBeUndefined();
});

test('Läuft eine Einheit aus dem Lab, startet kein Training. Ist sie gespeichert, läuft sie nach einem Neustart nicht weiter', () => {
  const app = boot();
  const unit = { id: 'u', sportId: 's', startedAt: 1, pausedAt: null, pausedMs: 0, inputs: {}, effort: null };
  app.setUnit(unit);
  expect(app.workoutActions.start({ id: 'x', date: 1, startTime: 1, exercises: [] })).toBe(false);
  expect(boot().getState().unit).toEqual(unit);
  app.addWorkout({ id: 'u', date: 1, startTime: 1, endTime: 2, exercises: [] });
  expect(boot().getState().unit).toBeNull();
});
