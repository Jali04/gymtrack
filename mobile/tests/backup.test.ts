// Sicherung schreiben und einlesen, auch Dateien der Web-App und Kaputtes.
import { readBackup, sizeOf, toBackup, toCsv } from '../src/core/backup';
import { dayKey } from '../src/core/ease';

const mockDisk = new Map<string, string>();
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => void mockDisk.set(k, v), remove: (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));

function boot() {
  jest.resetModules();
  const store = require('../src/state/store') as typeof import('../src/state/store');
  const { storage } = require('../src/state/storage') as typeof import('../src/state/storage');
  return { ...store, storage, lib: () => store.fullLibrary(store.getState()) };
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
  const file = JSON.parse(JSON.stringify(toBackup(old.backupOf(old.getState()), { ai_chats: [] })));
  const lib = old.lib();
  mockDisk.clear();
  const app = boot();
  app.importBackup(readBackup(file)!);
  const stamped = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'updated_at' ? undefined : v)));
  expect(sizeOf(app.lib())).toBe(sizeOf(lib));
  for (const k of ['templates', 'programs', 'workouts', 'measurements', 'supplements', 'supplement_log', 'nutrition_logs', 'nutrition_goals'] as const) expect(stamped(app.lib()[k])).toEqual(stamped(lib[k]));
  expect(app.storage.body('guest')).toEqual({ height: 181, age: 30 });
});

it('ein laufender Krankenstand kommt nur aus einer frischen Datei mit', () => {
  const now = Date.now();
  const lib = { ...readBackup(web())!.library };
  lib.profile = { ...lib.profile, weekStatus: { absences: [{ id: 'a', mode: 'sick', from: dayKey(now - 9 * DAY), to: null }] } };
  const file = (age: number) => JSON.parse(JSON.stringify(toBackup({ library: lib, body: {} }, undefined, new Date(now - age))));
  const [fresh, old] = [0, 5 * DAY].map((age) => readBackup(file(age), now)!.library.profile.weekStatus.absences![0].to);
  expect([fresh, old]).toEqual([null, dayKey(now - 5 * DAY)]);
});

it('Fremdes und Kaputtes', () => {
  for (const x of [null, [], 'x', {}, { exercises: [] }, { app: 'DSCPLN', library: null }, { exercises: 'x', workouts: [] }]) expect(readBackup(x)).toBeNull();
  const lists = ['exercises', 'templates', 'programs', 'workouts', 'measurements', 'supplements', 'supplement_log', 'nutrition_logs', 'nutrition_goals', 'food_library'];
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
  expect(toCsv(library, 'en')).toContain(';80.5;5;');
});
