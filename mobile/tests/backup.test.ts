// Sicherung schreiben und einlesen, auch Dateien der Web-App und Kaputtes.
import { readBackup, sizeOf, toBackup, toCsv } from '../src/core/backup';
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { dayKey } from '../src/core/ease';
import { entryType } from '../src/core/exercises';
import { formOf } from '../src/core/exercise-edit';
import { fakeDb } from './fake-db';

const mockUser = { id: 'u1', email: 'a@example.com', user_metadata: { consent_health_version: HEALTH_CONSENT_VERSION, age_confirmed_18: true } };
let mockDb: ReturnType<typeof fakeDb>;
const mockDisk = new Map<string, string>();
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => void mockDisk.set(k, v), remove: (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
jest.mock('../src/lib/supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: mockUser }, error: null }), signInWithPassword: async () => ({ data: { user: mockUser }, error: null }) },
    from: (table: string) => mockDb.client.from(table),
  },
}));

function boot() {
  jest.resetModules();
  const store = require('../src/state/store') as typeof import('../src/state/store');
  const { storage } = require('../src/state/storage') as typeof import('../src/state/storage');
  const account = require('../src/state/account') as typeof import('../src/state/account');
  return { ...store, ...account, storage, lib: () => store.fullLibrary(store.getState()) };
}
beforeEach(() => mockDisk.clear());

const DAY = 86_400_000;
const T = Date.parse('2026-11-02T17:00:00Z');
/** So sieht `db` in der Web-App aus (js/db.js, js/modals.js buildExportFile). */
const web = () => ({
  exercises: [{ id: 'e1', name: 'Bankdrücken', category: 'Brust' }, { id: 'e2', name: 'Kniebeugen', category: 'Beine' }, { id: 'x1', name: 'Liegestütz-Halten', category: 'Halten' }],
  customCategories: { Halten: 'isometric' },
  exerciseFlags: { e1: { muscles: { chest: 1 } } },
  templates: [{ id: 't1', name: 'Push', type: 'training', exerciseIds: ['e1', 'x1', 'weg'], domain: 'gym' }],
  programs: [{ id: 'p1', name: 'Woche', schedule: { 1: 't1' } }],
  activeProgram: { id: 'p1' },
  workouts: [
    { id: 'w1', date: new Date(T).toISOString(), startTime: T, endTime: T + 3.6e6, templateId: 't1', templateName: 'Push', exercises: [{ exId: 'e1', sets: [{ type: 'N', weight: 80.5, reps: 5 }] }, { exId: 'x1', sets: [{ secs: 40 }] }] },
    { id: 'w2', startTime: 'kaputt', exercises: 'x' },
    { id: 'w3', date: T + DAY, exercises: [{ exId: 'e2', sets: [{ weight: { böse: 1 }, reps: 3 }, null] }, null] },
  ],
  measurements: [{ id: 'm1', date: T, weight: 81.2, bf: null }, { id: 'm2', date: T, weight: 'x' }],
  supplements: [{ id: 's1', name: 'Kreatin', form: 'powder', timeOfDay: 'morgens', dosage: '5', dosageUnit: 'g', frequency: 'weekdays', frequencyDays: [1, 3], supplySize: 200, lastRefillTakenCount: 2, createdAt: T, active: true, pausePeriods: [] }],
  supplementLog: [{ id: 'l1', supId: 's1', date: '2026-11-02', taken: true }, { supId: 's1', date: 'gestern' }],
  nutritionLog: [{ id: 'n1', date: '2026-11-02', timeOfDay: 'lunch', name: 'Skyr', calories: 126, protein: 22, carbs: 8, fat: 0.4, grams: 200, loggedAmount: 200, loggedUnit: 'g' }],
  nutritionGoals: { calories: 2400, protein: 170, carbs: 260, fat: 75, height: 181, age: 30, weight: 999 },
  foodLibrary: [{ id: 'f77', name: 'Mein Brot', calories: 250, protein: 9, carbs: 45, fat: 2, servingSize: 100, isCustom: true }],
  mealPlans: [{ id: 'mp', name: 'Plan', content: 'Text', active: true }],
  weekStatus: { mode: 'sick', absences: [{ id: 'a1', mode: 'vacation', from: '2026-08-01', to: '2026-08-10' }, { id: 'a2', mode: 'sick', from: '2026-11-03', to: null }] },
  settings: { unit: 'lbs', weeklyGoal: 4 },
  progressPics: [],
});

it('liest eine Datei der Web-App, zweimal ergibt dasselbe', () => {
  const app = boot();
  expect(app.importBackup(readBackup(JSON.parse(JSON.stringify(web())))!)).toBeGreaterThan(8);
  const lib = app.lib();
  expect(lib.workouts.map((w) => w.id)).toEqual(['w3', 'w1']);
  expect(lib.workouts[1].exercises[0]).toMatchObject({ exId: 'e1', sets: [{ weight: 80.5, reps: 5 }] });
  // Verschachteltes in einem Satz fällt weg, der Rest bleibt.
  expect(lib.workouts[0].exercises).toEqual([{ exId: 'e2', sets: [{ reps: 3 }] }]);
  expect(lib.templates.map((x) => x.exerciseIds)).toEqual([['e1', 'x1']]);
  expect(lib.profile.exerciseFlags).toMatchObject({ e1: { muscles: { chest: 1 } }, x1: { type: 'isometric' } });
  expect(lib.profile.activeProgramId).toBe('p1');
  expect(lib.measurements!.map((m) => m.weight)).toEqual([81.2]);
  expect(lib.supplements![0]).toMatchObject({ name: 'Kreatin', time: 'morgens', plan: { frequency: 'weekdays', days: [1, 3] }, dose: { amount: '5', unit: 'g', stock: 200 } });
  expect(lib.supplement_log!.map((x) => x.date)).toEqual(['2026-11-02']);
  expect(lib.nutrition_logs![0]).toMatchObject({ meal: 'lunch', entry: { calories: 126, grams: 200 } });
  expect(lib.nutrition_goals![0].goals.calories).toBe(2400);
  expect(lib.food_library!.some((x) => x.name === 'Mein Brot')).toBe(true);
  expect(lib.meal_plans).toMatchObject([{ id: 'mp', name: 'Plan', content: 'Text', active: true }]);
  // Der offene Krankenstand aus einer alten Datei gilt nicht für heute.
  expect(lib.profile.weekStatus.absences!.map((a) => a.id)).toEqual(['a1']);
  expect([lib.profile.settings.weeklyGoal, app.getState().prefs.unit, app.storage.body('guest')]).toEqual([4, 'lbs', { height: 181, age: 30 }]);

  const before = JSON.stringify(app.lib());
  expect(app.importBackup(readBackup(web())!)).toBe(0);
  expect(JSON.stringify(app.lib())).toBe(before);
});

it('Vorhandenes bleibt, auch umbenannt', () => {
  const app = boot();
  app.importBackup(readBackup(web())!);
  const [template] = app.lib().templates;
  app.saveItem('templates', { ...template, name: 'Mein Push' });
  app.saveItem('supplements', { ...app.lib().supplements![0], name: 'Creatin' });
  app.saveItem('food_library', { ...app.lib().food_library!.find((x) => x.id === 'f77')!, name: 'Brot vom Bäcker' });
  app.saveItem('exercises', { ...app.lib().exercises.find((x) => x.id === 'x1')!, name: 'Halten' });
  const before = JSON.stringify(app.lib());
  expect(app.importBackup(readBackup(web())!)).toBe(0);
  expect(JSON.stringify(app.lib())).toBe(before);
});

it('eigene Sicherung: neues Handy hat danach dasselbe', () => {
  const old = boot();
  old.importBackup(readBackup(web())!);
  const file = JSON.parse(JSON.stringify(toBackup(old.backupOf(old.getState()), { account: { ai_chats: [] } })));
  const lib = old.lib();
  mockDisk.clear();
  const app = boot();
  app.importBackup(readBackup(file)!);
  const stamped = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'updated_at' ? undefined : v)));
  expect(sizeOf(app.lib())).toBe(sizeOf(lib));
  for (const k of ['templates', 'programs', 'workouts', 'measurements', 'supplements', 'supplement_log', 'nutrition_logs', 'nutrition_goals', 'meal_plans'] as const) expect(stamped(app.lib()[k])).toEqual(stamped(lib[k]));
  expect(app.storage.body('guest')).toEqual({ height: 181, age: 30 });
});

it('ein laufender Krankenstand kommt nur aus einer frischen Datei mit', () => {
  const now = Date.now();
  const lib = { ...readBackup(web())!.library };
  lib.profile = { ...lib.profile, weekStatus: { absences: [{ id: 'a', mode: 'sick', from: dayKey(now - 9 * DAY), to: null }] } };
  const file = (age: number) => JSON.parse(JSON.stringify(toBackup({ library: lib, body: {} }, {}, new Date(now - age))));
  const [fresh, old] = [0, 5 * DAY].map((age) => readBackup(file(age), now)!.library.profile.weekStatus.absences![0].to);
  expect([fresh, old]).toEqual([null, dayKey(now - 5 * DAY)]);
});

it('Fremdes und Kaputtes', () => {
  for (const x of [null, [], 'x', {}, { exercises: [] }, { app: 'DSCPLN', library: null }, { exercises: 'x', workouts: [] }]) expect(readBackup(x)).toBeNull();
  const lists = ['exercises', 'templates', 'programs', 'workouts', 'measurements', 'supplements', 'supplement_log', 'nutrition_logs', 'nutrition_goals', 'food_library', 'meal_plans'];
  const junk = [null, 1, 'x', [], {}, { id: null }, { id: 'a' }, { id: { x: 1 }, name: {} }];
  const file = { app: 'DSCPLN', library: { ...Object.fromEntries(lists.map((k) => [k, junk])), profile: 'x' } };
  const app = boot();
  expect(() => app.importBackup(readBackup(file)!)).not.toThrow();
});

it('Tabelle: eine Zeile je Satz, Komma im Deutschen, keine Formeln', () => {
  const { library } = readBackup(web())!;
  library.exercises[0] = { ...library.exercises[0], name: '=1+1;"x"' };
  const rows = toCsv(library, 'de').split('\r\n');
  expect(rows).toHaveLength(4);
  expect(rows[0].startsWith('\uFEFFDatum;Uhrzeit')).toBe(true);
  expect(rows[1]).toMatch(/^02\.11\.2026;\d\d:\d\d;Push;"'=1\+1;""x""";strength;1;N;80,5;5;/);
  expect(toCsv(library, 'en')).toContain(',80.5,5,');
});

/* ---- Mit Konto ---- */

const w1 = (x = {}) => ({ id: 'w1', date: T, startTime: T, endTime: T + 1000, exercises: [{ exId: 'e1', sets: [{ weight: 80, reps: 5 }] }], ...x });
const file = (x = {}) => readBackup({ exercises: [{ id: 'e1', name: 'Bankdrücken', category: 'Brust' }], workouts: [], ...x })!;
async function online(tables = {}) {
  mockDb = fakeDb({ profiles: [{ id: 'u1', updated_at: 1, settings: {} }], ...tables });
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  return app;
}

it('Was im Konto schon steht, überschreibt eine Datei nie, auch wenn dieses Gerät es noch nicht kennt', async () => {
  const app = await online();
  const t = Date.now() - 60_000;
  mockDb.tables.templates = [{ id: 't1', user_id: 'u1', name: 'Push NEU', type: 'training', exercise_ids: ['e1', 'e2', 'e3'], domain: 'gym', updated_at: t }];
  mockDb.tables.measurements = [{ id: 'm1', user_id: 'u1', date: T, weight: 79, bf: 15, note: 'neu', updated_at: t }];
  app.importBackup(file({ templates: [{ id: 't1', name: 'Push alt', exerciseIds: ['e1'] }], measurements: [{ id: 'm1', date: T, weight: 85 }, { id: 'm2', date: T, weight: 86 }] }));
  await app.syncNow();
  expect(mockDb.tables.templates[0]).toMatchObject({ name: 'Push NEU', exercise_ids: ['e1', 'e2', 'e3'], updated_at: t });
  expect(mockDb.tables.measurements.map((x) => [x.id, x.weight])).toEqual([['m1', 79], ['m2', 86]]);
});

it('Gelöschtes kommt zurück, vor und nach dem Abgleich', async () => {
  const app = await online({ workouts: [{ id: 'w1', user_id: 'u1', start_time: T, end_time: T + 1, date: T, exercises: [], updated_at: Date.now() + 120_000 }] });
  for (const wait of [false, true]) {
    app.pastActions.remove('w1');
    if (wait) await app.syncNow();
    expect(app.importBackup(file({ workouts: [w1()] }), wait ? (await app.freshLibrary())! : undefined)).toBe(1);
    expect(app.lib().workouts).toHaveLength(1);
    await app.syncNow();
    expect([mockDb.tables.workouts.length, app.lib().workouts.length, app.getState().sync]).toEqual([1, 1, 'idle']);
  }
});

it('Vor dem Einlesen zählt nur ein gelungener Abgleich', async () => {
  const app = await online();
  expect(await app.freshLibrary()).toBeGreaterThan(0);
  mockUser.user_metadata.age_confirmed_18 = false;
  expect(await app.freshLibrary()).toBeNull();
  expect(await app.accountRest()).toBeNull();
  mockUser.user_metadata.age_confirmed_18 = true;
  expect(await app.accountRest()).toMatchObject({ email: 'a@example.com', profile: { id: 'u1' }, supplements: [] });
});

/* ---- Vorhandenes und Einlesen, zweimal ---- */

it('zwei gleichnamige Supplements behalten ihre eigenen Haken', () => {
  const app = boot();
  const both = () => file({
    supplements: [{ id: 's1', name: 'Magnesium', timeOfDay: 'morgens', supplySize: 100 }, { id: 's2', name: 'Magnesium', timeOfDay: 'abends', supplySize: 100 }],
    supplementLog: [{ id: 'a', supId: 's1', date: '2026-11-01' }, { id: 'b', supId: 's2', date: '2026-11-02' }],
  });
  app.importBackup(both());
  const before = JSON.stringify(app.lib());
  expect([app.importBackup(both()), JSON.stringify(app.lib())]).toEqual([0, before]);
});

it('umbenannte Startübung, geänderter Typ, geleerte Notiz und umbenanntes Startlebensmittel kommen nicht doppelt', () => {
  const app = boot();
  const f = () => file({
    exercises: [{ id: 'e1', name: 'Bankdrücken', category: 'Brust' }, { id: 'x9', name: 'Plank', category: 'Brust', notes: 'alt' }], workouts: [w1()],
    foodLibrary: [{ id: 'f8', name: 'Banane', calories: 90, protein: 1.1, carbs: 20, fat: 0.2, servingSize: 100, isCustom: false }],
  });
  app.importBackup(f());
  const of = (id: string) => app.lib().exercises.find((x) => x.id === id)!;
  app.saveItem('exercises', { ...of('e1'), name: 'Bench' });
  const form = formOf(app.lib(), of('x9'));
  app.exerciseActions.save('x9', form, { ...form, type: 'isometric', notes: '' });
  app.saveItem('food_library', { ...app.lib().food_library!.find((x) => x.id === 'f8')!, name: 'Bio-Banane' });
  const before = JSON.stringify(app.lib());
  expect([app.importBackup(f()), JSON.stringify(app.lib())]).toEqual([0, before]);
});

it('freie Übung aus einer eigenen Kategorie behält ihren Typ', () => {
  const app = boot();
  const f = file({ customCategories: { Halten: 'isometric' }, workouts: [w1({ exercises: [{ isCustom: true, customName: 'Hang', customCategory: 'Halten', sets: [{ secs: 40 }] }] })] });
  app.importBackup(f);
  expect(entryType(app.lib(), app.lib().workouts[0].exercises[0])).toBe('isometric');
});

it('Objekte statt Text, fremde Stempel und unmögliche Zahlen kommen nicht in die App', () => {
  const app = boot();
  const x = { toString: 1 };
  app.importBackup(file({
    exercises: [{ id: 'e1', name: 'Bankdrücken', category: 'Brust', notes: x }], exerciseFlags: { e1: { type: x, muscles: { chest: x, back: 1 } } },
    workouts: [w1({ templateName: x, notes: x, updated_at: 9e15 }), w1({ id: 'w2', date: 1e300, startTime: 1e300 }), w1({ id: 'w3', date: T + 0.4, startTime: T + 0.4 })],
    templates: [{ id: 't1', name: 'Push', exerciseIds: ['e1'], targets: { e1: { sets: x, repsMin: 5 } }, updated_at: 9e15 }],
    measurements: [{ id: 'm1', date: T, weight: 80, note: x }, { id: 'm2', date: T, weight: Infinity }],
  }));
  const lib = app.lib();
  expect(lib.workouts.map((w) => [w.id, w.date, w.templateName, w.notes])).toEqual([['w1', T, null, null], ['w3', T, null, null]]);
  expect([lib.exercises[0].notes, lib.measurements!.map((m) => m.note), lib.templates[0].targets]).toEqual([null, [null], { e1: { repsMin: 5 } }]);
  expect(lib.profile.exerciseFlags.e1).toEqual({ muscles: { back: 1 } });
  expect(Math.max(...[...lib.workouts, ...lib.templates].map((i) => i.updated_at!))).toBeLessThan(Date.now() + 1000);
});

it('neues Handy: archivierte Startübungen, großer Vorrat und Pläne aus alten Dateien kommen richtig an', () => {
  const app = boot();
  app.importBackup(file({
    exercises: [{ id: 'e9', name: 'Laufen', category: 'Cardio' }, { id: 'e1', name: 'Bankdrücken', category: 'Brust' }], exerciseFlags: { e9: { archived: true }, e1: { type: 'time' } },
    supplements: [{ id: 's1', name: 'Kreatin', supplySize: 2_500_000, lastRefillTakenCount: -1 }],
    templates: [{ id: 17, name: 'Push', exerciseIds: ['e1'] }], programs: [{ id: 7, name: 'Neu', schedule: { 1: 17 } }, { id: 8, name: 'Alt', days: [{ templateId: 17 }, {}, {}, {}, {}, {}, { templateId: 17 }] }],
    weekStatus: { absences: [{ id: 'd', mode: 'deload', from: '2026-10-01', to: null }] },
    workouts: [w1({ exercises: [{ isCustom: true, customName: 123, exType: 'x', sets: [{ reps: 3 }] }] })],
  }));
  const lib = app.lib();
  expect(lib.profile.exerciseFlags).toMatchObject({ e9: { archived: true }, e1: { type: 'time' } });
  expect(lib.exercises.filter((x) => x.name === 'Bankdrücken')).toHaveLength(1);
  expect(lib.supplements).toHaveLength(1);
  expect(lib.programs.map((p) => p.schedule)).toEqual([{ 1: '17' }, { 1: '17', 0: '17' }]);
  expect(lib.workouts[0].exercises[0]).toMatchObject({ customName: '123', exType: 'strength' });
});

it('ein offener Deload endet nach sieben Tagen, nicht erst mit der Datei', () => {
  const lib = file().library;
  lib.profile = { ...lib.profile, weekStatus: { absences: [{ id: 'd', mode: 'deload', from: '2026-10-01', to: null }] } };
  const own = JSON.parse(JSON.stringify(toBackup({ library: lib, body: {} }, {}, new Date('2026-12-01T12:00:00Z'))));
  expect(readBackup(own, Date.parse('2026-12-10'))!.library.profile.weekStatus.absences![0].to).toBe('2026-10-07');
});

it('hochgeladen, aber nicht geladen, reicht vor dem Einlesen nicht', async () => {
  const app = await online();
  app.importBackup(file({ workouts: [w1()] }));
  const from = mockDb.client.from;
  mockDb.client.from = (table: string) => {
    if (table === 'meal_plans') throw new Error('offline');
    return from(table);
  };
  expect(await app.freshLibrary()).toBeNull();
  expect(mockDb.tables.workouts).toHaveLength(1);
});
