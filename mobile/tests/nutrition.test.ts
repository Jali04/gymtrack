// Ernährung: rechnen, speichern wie die Web-App, abgleichen.
import { readFileSync } from 'fs';
import { join } from 'path';

import { goalProblem, suggestGoals, type BodyData } from '../src/core/calorie-goal';
import { readBackup } from '../src/core/backup';
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { dayKey, shiftDay } from '../src/core/ease';
import { mergeItem } from '../src/core/edits';
import { emptyLibrary } from '../src/core/exercises';
import {
  againEntry, dayBefore, foodProblem, foodsOf, goalsOf, isUnclear, logsOn, macroKcal, mealAt, mealOf, mealPlanOf, mealPlansOf, planToEdit, parseValue, per100, pieceWeight, portion, proteinWeek, quickEntry, recentOf, sumOf,
} from '../src/core/nutrition';
import { foodColumns, foodLogColumns, fromFood, fromFoodLog, toFood, toFoodLog } from '../src/core/rows';
import { START_FOODS } from '../src/core/start-foods';
import type { FoodEntry, FoodLog, Library } from '../src/core/types';
import { portionText } from '../src/features/food';
import { setLang } from '../src/lib/i18n';
import { fakeDb } from './fake-db';
import { library, NOW } from './fixtures';

const mockDisk = new Map<string, string>();
let mockDb = fakeDb();
let mockUser: any;
jest.mock('expo-router', () => ({ router: {} }));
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

type App = typeof import('../src/state/store') & typeof import('../src/state/account') & typeof import('../src/state/storage');
function boot(): App {
  let app!: App;
  jest.isolateModules(() => {
    app = { ...require('../src/state/store'), ...require('../src/state/account'), ...require('../src/state/storage') };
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
const oats: FoodEntry = { name: 'Haferflocken', calories: 222, protein: 7.8, carbs: 35.4, fat: 4.2, grams: 60, amount: 60, unit: 'g' };
const log = (id: string, patch: Partial<FoodLog> = {}, entry: Partial<FoodEntry> = {}): FoodLog => ({ id, date: today, meal: 'breakfast', entry: { ...oats, ...entry }, ...patch });
const web = (file: string) => readFileSync(join(__dirname, '../../js', file), 'utf8');

describe('Tag', () => {
  it('gehört in die Mahlzeit, ohne Angabe ist es ein Snack', () => {
    expect(['lunch', '', 'brunch'].map((meal) => mealOf(log('a', { meal })))).toEqual(['lunch', 'snack', 'snack']);
    expect([4, 5, 10, 11, 14, 15, 17, 18, 23].map(mealAt)).toEqual(['dinner', 'breakfast', 'breakfast', 'lunch', 'lunch', 'snack', 'snack', 'dinner', 'dinner']);
  });
  it('zählt nur den Tag zusammen und bietet die Mahlzeit vom Vortag an', () => {
    const yesterday = shiftDay(today, -1);
    const lib = library({ nutrition_logs: [log('a'), log('b', { meal: 'lunch' }), log('c', { date: yesterday }), log('d', { date: yesterday, meal: 'dinner' })] });
    expect(sumOf(logsOn(lib, today))).toEqual({ calories: 444, protein: 15.6, carbs: 70.8, fat: 8.4 });
    expect(dayBefore(lib, today, 'dinner').map((x) => x.id)).toEqual(['d']);
    expect(logsOn(library({}), today)).toEqual([]);
  });
  it('zeigt zuletzt Gegessenes einmal, das neueste zuerst', () => {
    const lib = library({ nutrition_logs: [log('a', { updated_at: 1 }), log('b', { updated_at: 3 }, { name: 'haferflocken ', grams: 80 }), log('c', { updated_at: 2 }, { name: 'Quark' })] });
    expect(recentOf(lib).map((x) => x.id)).toEqual(['b', 'c']);
    expect(recentOf(lib, 'qua').map((x) => x.id)).toEqual(['c']);
    expect(recentOf(lib, '', 1)).toHaveLength(1);
  });
});

describe('Eiweißwoche', () => {
  const ago = (n: number) => shiftDay(today, -n);
  /** Ein gut gefüllter Tag: zwei Mahlzeiten, 1600 kcal */
  const full = (date: string, protein: number): FoodLog[] => [
    log(`${date}a`, { date }, { calories: 800, protein: protein / 2 }),
    log(`${date}b`, { date, meal: 'dinner' }, { calories: 800, protein: protein / 2 }),
  ];
  const week = (logs: FoodLog[], day = today) => proteinWeek(library({ nutrition_logs: logs }), day, today);

  it('mittelt erst ab vier Tagen und lässt heute und leere Tage weg', () => {
    const three = [...full(ago(1), 100), ...full(ago(2), 120), ...full(ago(4), 140)];
    expect(week([...three, ...full(today, 10)]).average).toBeNull();
    const { days, average } = week([...three, ...full(ago(6), 160), ...full(today, 10)]);
    expect(average).toEqual({ grams: 130, counted: 4 });
    expect(days.map((x) => [x.grams, x.logged])).toEqual([[160, true], [0, false], [140, true], [0, false], [120, true], [100, true], [10, true]]);
  });
  it('zählt Tage mit nur einer Mahlzeit, wenig Kalorien oder viel Unbekanntem nicht mit', () => {
    const base = [1, 2, 3].flatMap((n) => full(ago(n), 100));
    const quick = (calories: number, protein = 0) => ({ ...log('q', { date: ago(4), meal: 'lunch' }), entry: quickEntry('Pizza', calories, protein) });
    const counted = (logs: FoodLog[]) => week([...base, ...logs]).average?.counted ?? null;
    expect(counted([log('x', { date: ago(4) }, { calories: 1600 })])).toBeNull();
    expect(counted(full(ago(4), 100).map((x) => ({ ...x, entry: { ...x.entry, calories: 400 } })))).toBeNull();
    expect(counted([...full(ago(4), 100), quick(900)])).toBeNull();
    expect(counted([...full(ago(4), 100), quick(100)])).toBe(4);
    expect(counted([...full(ago(4), 100), quick(900, 40)])).toBe(4);
  });
  it('sagt „mindestens“, wenn bei einem Schnelleintrag das Eiweiß fehlt', () => {
    const day = (entry: FoodEntry) => week([log('a'), { ...log('b'), entry }]).days[6].atLeast;
    expect([day(quickEntry('Pizza', 900, 0)), day(quickEntry('Pizza', 900, 30)), day({ ...oats, protein: 0 })]).toEqual([true, false, false]);
  });
  it('bleibt stehen, welchen Tag man darin auch wählt', () => {
    const ends = (day: string) => week([], day).days[6].day;
    expect([0, 6, 7, 10, 13, 14, 300].map((n) => ends(ago(n)))).toEqual([0, 0, 7, 7, 7, 14, 294].map(ago));
  });
  it('mittelt eine ältere Woche aus allen sieben Tagen', () => {
    expect(week([10, 11, 12, 13].flatMap((n) => full(ago(n), 90)), ago(10)).average).toEqual({ grams: 90, counted: 4 });
  });
});

describe('Mengen', () => {
  it('rechnet und rundet wie die Web-App', () => {
    for (const x of START_FOODS) for (const grams of [7, 33.5, 100, 250]) {
      const e = portion(x.name, { ...x.per, grams: 100 }, grams);
      const f = grams / 100;
      expect([e.calories, e.protein, e.carbs, e.fat]).toEqual([
        Math.round(x.per.calories * f), Math.round(x.per.protein * f * 10) / 10, Math.round(x.per.carbs * f * 10) / 10, Math.round(x.per.fat * f * 10) / 10,
      ]);
    }
  });
  it('erkennt Stücke am ganzen Wort, mit den Gewichten der Web-App', () => {
    const names = ['Ei', 'Vollei (Größe M)', '2 Eier', 'Reis (ungekocht)', 'Eiweißbrot', 'Fleisch', 'Banane', 'Apfel', 'Apfelsaft', 'Kartoffel', 'Kartoffelsuppe'];
    expect(names.map(pieceWeight)).toEqual([60, 60, 60, null, null, null, 120, 150, null, 100, null]);
    const weigh = new Function('window', 'document', 'lang', `${web('nutrition.js')}; return _getUnitWeightInGrams`)({}, { addEventListener() {} }, 'de');
    for (const name of names) if (pieceWeight(name)) expect(weigh(name, 'pcs')).toBe(pieceWeight(name));
  });
  it('zeigt auch die Einheiten der Web-App', () => {
    setLang('de');
    expect([[2, 'pcs', 120], [3, 'tbsp', 45], [250, 'ml', 250], [1.5, 'kg', 1500], [60, 'g', 60], [null, null, 60], [1, 'becher', 200], [null, 'g', 0]]
      .map(([amount, unit, grams]) => portionText({ ...oats, amount, unit, grams } as FoodEntry, 'de')))
      .toEqual(['2 Stück (120 g)', '3 EL (45 g)', '250 ml', '1,5 kg', '60 g', '60 g', '200 g', '']);
  });
  it('liest Zahlen mit Null, aber ohne Tausenderpunkt', () => {
    expect(['0', '0,0', '0,5', '12.5', '1.000', 'x', '', '-1', '101'].map((x) => parseValue(x, 'de', 100))).toEqual([0, 0, 0.5, 12.5, null, null, null, null, null]);
  });
});

describe('Lebensmittel', () => {
  it('startet mit derselben Liste wie die Web-App', () => {
    const code = web('db.js').match(/const DEFAULT_FOODS = (\[[\s\S]*?\]);/)![1];
    const theirs = new Function(`return ${code}`)();
    expect(START_FOODS.map(({ id, name, per: { size, ...per }, custom }) => ({ id, name, ...per, servingSize: size, isCustom: custom }))).toEqual(theirs);
    expect(emptyLibrary().food_library).toBe(START_FOODS);
  });
  it('findet Treffer am Wortanfang zuerst', () => {
    expect(foodsOf(library({ food_library: START_FOODS }), 'ei').map((x) => x.name)).toEqual(['Reis (ungekocht)', 'Vollei (Größe M)', 'Whey Protein']);
    expect(foodsOf(library({ food_library: START_FOODS }), 'b').map((x) => x.name)[0]).toBe('Banane');
  });
  it('prüft die Werte', () => {
    const v = (calories: number, protein: number, carbs: number, fat: number) => foodProblem({ calories, protein, carbs, fat });
    for (const x of START_FOODS) expect([x.name, foodProblem(x.per)]).toEqual([x.name, null]);
    expect([v(1550, 13, 59, 7), v(400, 50, 50, 20), v(43, 0.5, 3.6, 0), v(230, 0, 0, 0), v(370, 1, 5, 1), v(900, 0, 0, 100), v(0, 0, 0, 0)])
      .toEqual(['kcalTooHigh', 'tooMuch', null, 'mismatch', 'mismatch', null, null]);
  });
  it('schätzt kein Stückgewicht, wo der Name etwas anderes meint', () => {
    expect(['Kartoffel Chips', 'Cherry Tomaten', 'Bananenbrot', 'Egg noodles', 'Bananensaft'].map(pieceWeight)).toEqual([null, null, null, null, null]);
    expect(['Banane', 'Kartoffeln', 'Vollei (Größe M)', '2 Scheiben Brot'].map(pieceWeight)).toEqual([120, 100, 60, 35]);
    expect(parseValue(',5', 'de', 10)).toBe(0.5);
  });
  it('noch einmal nimmt die heutigen Werte', () => {
    const now = { ...START_FOODS[0], per: { ...START_FOODS[0].per, calories: 355 } };
    const old = { ...portion('Haferflocken', { ...START_FOODS[0].per, grams: 100 }, 60), amount: 2, unit: 'tbsp' };
    expect(againEntry(library({ food_library: [now] }), old)).toMatchObject({ calories: 213, grams: 60, amount: 2, unit: 'tbsp' });
    expect(againEntry(library({ food_library: [now, { ...now, id: 'x' }] }), old)).toBe(old);
  });
  it('rechnet Werte je Stück um', () => {
    expect(per100({ calories: 86, protein: 7.5, carbs: 0.4, fat: 5.9 }, 60)).toEqual({ calories: 143, protein: 12.5, carbs: 0.7, fat: 9.8 });
  });
});

describe('Richtwerte', () => {
  const goals = (g: number[]) => library({ nutrition_goals: [{ id: 'goals', goals: { calories: g[0], protein: g[1], carbs: g[2], fat: g[3] } }] });
  it('Startwerte der Web-App hat niemand festgelegt', () => {
    expect(web('db.js')).toContain('db.nutritionGoals = { calories: 2000, protein: 150, carbs: 200, fat: 70 }');
    expect([goalsOf(goals([2000, 150, 200, 70])), goalsOf(goals([0, 0, 0, 0])), goalsOf(library({}))]).toEqual([null, null, null]);
    expect(goalsOf(goals([2000, 150, 200, 71]))).toMatchObject({ fat: 71 });
  });

  const body: BodyData = { weight: 80, height: 180, age: 30, sex: 'male', activity: 'medium', aim: 'lose', slow: false };
  it('schlägt vor, was die Fachprüfung festgelegt hat', () => {
    expect(suggestGoals(body).goals).toEqual({ calories: 2260, protein: 160, carbs: 243, fat: 72 });
    expect(suggestGoals({ ...body, sex: 'female', weight: 60, height: 165, activity: 'low' })).toMatchObject({ goals: { calories: 1330, protein: 96, carbs: 142, fat: 42 }, raised: true });
    expect(suggestGoals({ ...body, sex: 'female', weight: 100, height: 165, age: 40, activity: 'low' }).goals).toEqual({ calories: 1680, protein: 131, carbs: 161, fat: 57 });
  });
  it('warnt vor zu niedrigen Zielen, auch aus dem Rechner, und bremst nahe am Untergewicht', () => {
    const old = { ...body, sex: 'female' as const, activity: 'low' as const, aim: 'maintain' as const };
    const small = suggestGoals({ ...old, weight: 55, height: 155, age: 75 }).goals.calories;
    const tiny = suggestGoals({ ...old, weight: 36, height: 140, age: 88 }).goals.calories;
    expect([small, goalProblem(small, 'female'), tiny, goalProblem(tiny, 'female')]).toEqual([1180, 'low', 760, 'tooLow']);
    expect([goalProblem(1250), goalProblem(1250, 'female'), goalProblem(1500)]).toEqual(['low', null, null]);
    expect(suggestGoals({ ...body, sex: 'female', weight: 51, height: 165 })).toMatchObject({ burned: 1910, goals: { calories: 1720 } });
    expect(suggestGoals({ ...body, weight: 60, height: 165, age: 75, activity: 'low' })).toMatchObject({ goals: { calories: 1500 }, holds: true });
  });
  it('bleibt für jeden Körper über Grundumsatz und Mindestmenge, und die Nährstoffe passen dazu', () => {
    const sexes = ['male', 'female', 'none'] as const;
    for (const sex of sexes) for (const weight of [35, 50, 70, 110, 300]) for (const height of [130, 165, 220]) for (const age of [18, 60, 100])
      for (const activity of ['low', 'high'] as const) for (const aim of ['maintain', 'lose', 'gain'] as const) for (const slow of [true, false]) {
        const s = suggestGoals({ weight, height, age, sex, activity, aim, slow });
        const base = 10 * weight + 6.25 * height - 5 * age + { male: 5, female: -161, none: -78 }[sex];
        if (base < 500) continue;
        expect(s.goals.calories).toBeGreaterThanOrEqual(Math.min(s.burned, Math.max(base, sex === 'female' ? 1200 : 1500)) - 10);
        if (aim === 'lose') expect(s.goals.calories).toBeLessThanOrEqual(s.burned);
        if (aim === 'lose' && weight / (height / 100) ** 2 < 18.5) expect(s.goals.calories).toBe(s.burned);
        if (s.goals.carbs) expect(Math.abs(macroKcal(s.goals) - s.goals.calories)).toBeLessThanOrEqual(2);
      }
  });
});

it('zeigt den aktiven Plan, sonst den ersten mit Text', () => {
  const plan = (id: string, active: boolean, order: number, content = 'x') => ({ id, name: id, content, active, order });
  expect(mealPlanOf(library({ meal_plans: [plan('a', false, 1), plan('b', true, 2), plan('c', false, 0)] }))?.id).toBe('b');
  expect(mealPlanOf(library({ meal_plans: [plan('a', false, 1), plan('b', true, 2, ' '), plan('c', false, 0)] }))?.id).toBe('c');
  expect(mealPlanOf(library({}))).toBeNull();
  const cleared = library({ meal_plans: [plan('a', false, 1, ''), plan('b', true, 2, ' ')] });
  expect([mealPlanOf(cleared), planToEdit(cleared)?.id, planToEdit(library({}))]).toEqual([null, 'b', null]);
});

describe('Zeilen im Konto', () => {
  it('kommen unverändert zurück und passen zur Web-App', () => {
    const row = { id: 'a', date: today, time_of_day: 'lunch', name: 'Ei', calories: 172, protein: 15, carbs: 0.8, fat: 11.9, grams: 120, logged_amount: 2, logged_unit: 'pcs', updated_at: 5 };
    const { id: _a, updated_at: _b, ...fields } = row;
    expect(foodLogColumns(fromFoodLog(toFoodLog(row)))).toEqual(fields);
    const food = { id: 'x', name: 'Ei', calories: 143, protein: 12.5, carbs: 0.7, fat: 9.9, serving_size: 1, is_custom: true, updated_at: 5 };
    const { id: _c, updated_at: _d, ...values } = food;
    expect(foodColumns(fromFood(toFood(food)))).toEqual(values);
    expect(isUnclear(toFood(food))).toBe(true);
  });
  it('mischt nie Kalorien der einen mit der Menge der anderen Änderung', () => {
    const base = log('a');
    const merged = mergeItem(base, { ...base, entry: { ...oats, grams: 120, calories: 444 } }, { ...base, meal: 'dinner', entry: { ...oats, protein: 99 } });
    expect(merged).toMatchObject({ meal: 'dinner', entry: { grams: 120, calories: 444, protein: 7.8 } });
  });
});

describe('Abgleich', () => {
  const user = 'anna';
  const row = (id: string, patch = {}) => ({ ...foodLogColumns(fromFoodLog(log(id))), id, user_id: user, updated_at: NOW - 1000, ...patch });
  const inAccount = (table: string) => mockDb.tables[table] ?? [];
  beforeEach(() => {
    mockDisk.clear();
    mockUser = { id: user, email: 'a@example.com', user_metadata: { age_confirmed_18: true, consent_health_version: HEALTH_CONSENT_VERSION } };
    mockDb = fakeDb({ profiles: [{ id: user, updated_at: 1, settings: {} }], nutrition_logs: [row('w')] });
  });

  it('legt mehrere Einträge in einer Anfrage an, Haken von Supplements in einer eigenen', async () => {
    mockDb.tables.supplements = [{ id: 's', user_id: user, name: 'Kreatin', updated_at: 1 }];
    const app = await signedIn();
    app.addFoodLogs([oats, quickEntry('Pizza', 900, 30)], today, 'dinner');
    app.setTaken(['s'], today, true);
    await app.syncNow();
    expect(mockDb.calls.filter((c) => c.op === 'insert').map((c) => [c.table, c.values.length])).toEqual([['supplement_log', 1], ['nutrition_logs', 2]]);
    expect(inAccount('nutrition_logs').find((x) => x.name === 'Pizza')).toMatchObject({ user_id: user, date: today, time_of_day: 'dinner', calories: 900, protein: 30, carbs: 0, fat: 0, grams: 0, logged_amount: null, logged_unit: 'g' });
    expect(app.getState().edits).toEqual([]);
  });
  it('ändert und löscht, und das Zurücknehmen legt den Eintrag wieder an', async () => {
    const app = await signedIn();
    const first = app.fullLibrary(app.getState()).nutrition_logs![0];
    app.saveFoodLog(first, { ...first, meal: 'snack' });
    await app.syncNow();
    expect(mockDb.calls.at(-1)).toMatchObject({ op: 'update', values: { time_of_day: 'snack' } });
    expect(mockDb.calls.at(-1)!.values).not.toHaveProperty('calories');
    const now = app.fullLibrary(app.getState()).nutrition_logs![0];
    app.removeFoodLogs(['w']);
    await app.syncNow();
    expect(inAccount('nutrition_logs')).toEqual([]);
    app.restoreFoodLog(now);
    await app.syncNow();
    expect(inAccount('nutrition_logs')).toMatchObject([{ id: 'w', time_of_day: 'snack', calories: 222 }]);
  });
  it('Richtwerte: eine Zeile je Konto, neu angelegt und geändert', async () => {
    const app = await signedIn();
    app.saveNutritionGoals({ calories: 2200, protein: 140, carbs: 250, fat: 70 });
    await app.syncNow();
    expect(inAccount('nutrition_goals')).toEqual([{ user_id: user, calories: 2200, protein: 140, carbs: 250, fat: 70, updated_at: expect.any(Number) }]);
    app.saveNutritionGoals({ calories: 2300, protein: 140, carbs: 275, fat: 70 });
    await app.syncNow();
    expect(inAccount('nutrition_goals')).toMatchObject([{ calories: 2300, carbs: 275 }]);
    expect(app.getState().edits).toEqual([]);
    expect(goalsOf(app.getState().library)).toMatchObject({ calories: 2300 });
  });
  it('Richtwerte aus zwei Quellen werden nie gemischt, die spätere Änderung gilt', async () => {
    const theirs = { user_id: user, calories: 1900, protein: 120, carbs: 190, fat: 60 };
    for (const [later, expected] of [[60_000, 1900], [-60_000, 2300]]) {
      mockDb.tables.nutrition_goals = [{ user_id: user, calories: 2000, protein: 150, carbs: 200, fat: 70, updated_at: 5 }];
      mockDisk.clear();
      const app = await signedIn();
      app.saveNutritionGoals({ calories: 2300, protein: 140, carbs: 275, fat: 70 });
      mockDb.tables.nutrition_goals = [{ ...theirs, updated_at: Date.now() + later }];
      await app.syncNow();
      expect(inAccount('nutrition_goals')[0]).toMatchObject(expected === 1900 ? theirs : { calories: 2300, protein: 140, carbs: 275, fat: 70 });
    }
  });
  it('die Startliste steht vor dem ersten eigenen Lebensmittel im Konto', async () => {
    const app = await signedIn();
    expect(app.fullLibrary(app.getState()).food_library).toHaveLength(8);
    app.saveFood(null, { id: 'q', name: 'Skyr', per: { calories: 63, protein: 11, carbs: 4, fat: 0.2, size: 100 }, custom: true });
    await app.syncNow();
    expect(inAccount('food_library')).toHaveLength(9);
    expect(inAccount('food_library')[0]).toMatchObject({ id: 'f1', user_id: user, name: 'Haferflocken', calories: 370, serving_size: 100, is_custom: false, updated_at: 1 });
    expect(app.fullLibrary(app.getState()).food_library).toHaveLength(9);
  });
  it('nach dem Aktualisieren der App erst nach dem Abgleich', async () => {
    const app = await signedIn();
    const { nutrition_logs: _a, nutrition_goals: _b, food_library: _c, meal_plans: _d, ...old } = app.getState().library;
    app.saveLibrary(old as Library, 1);
    expect(app.nutritionReady(app.getState())).toBe(false);
    await app.syncNow();
    expect(app.nutritionReady(app.getState())).toBe(true);
  });
  it('übernimmt ohne Konto Eingetragenes, ohne Lebensmittel und Richtwerte im Konto zu ersetzen', async () => {
    mockDb.tables.food_library = [{ ...foodColumns(fromFood(START_FOODS[0])), id: 'z', user_id: user, name: 'Skyr', updated_at: 5 }];
    mockDb.tables.nutrition_goals = [{ user_id: user, calories: 1900, protein: 120, carbs: 190, fat: 60, updated_at: 5 }];
    const guest = boot();
    const own = (id: string, name: string) => ({ id, name, per: { calories: 63, protein: 11, carbs: 4, fat: 0.2, size: 100 }, custom: true });
    guest.saveFood(null, own('g1', 'skyr'));
    guest.saveFood(null, own('g2', 'Tofu'));
    guest.saveFood(START_FOODS[1], { ...START_FOODS[1], name: 'Hähnchen' });
    guest.saveNutritionGoals({ calories: 2300, protein: 140, carbs: 275, fat: 70 });
    guest.addFoodLogs([oats], today, 'lunch');
    const app = await signedIn();
    app.adoptGuest();
    await app.syncNow();
    expect(inAccount('food_library').map((x) => x.name).sort()).toEqual(['Hähnchen', 'Skyr', 'Tofu']);
    expect(inAccount('nutrition_goals')).toMatchObject([{ calories: 1900 }]);
    expect(inAccount('nutrition_logs').map((x) => x.time_of_day).sort()).toEqual(['breakfast', 'lunch']);
  });
  it('ein ohne Konto berichtigtes Startlebensmittel gilt auch im Konto', async () => {
    const guest = boot();
    const mine = { ...START_FOODS[0].per, calories: 355 };
    guest.saveFood(START_FOODS[0], { ...START_FOODS[0], per: mine });
    guest.storage.saveBody('guest', { height: 170 });
    guest.storage.saveProducts('guest', { 1: 'a' });
    const app = await signedIn();
    app.adoptGuest();
    await app.syncNow();
    expect(inAccount('food_library').filter((x) => x.name === 'Haferflocken')).toMatchObject([{ calories: 355 }]);
    expect([app.storage.body('guest'), app.storage.body(user)]).toEqual([{}, { height: 170 }]);
    expect([app.storage.products('guest'), app.storage.products(user)]).toEqual([{}, { 1: 'a' }]);
  });
  it('eigene Richtwerte schlagen die Startwerte, die das Web inzwischen angelegt hat', async () => {
    const app = await signedIn();
    app.saveNutritionGoals({ calories: 2300, protein: 140, carbs: 275, fat: 70 });
    mockDb.tables.nutrition_goals = [{ user_id: user, calories: 2000, protein: 150, carbs: 200, fat: 70, updated_at: Date.now() + 60_000 }];
    await app.syncNow();
    expect(inAccount('nutrition_goals')).toMatchObject([{ calories: 2300 }]);
  });
  it('Ernährungsplan: anlegen, ändern, leeren und einen anderen wählen', async () => {
    mockDb.tables.meal_plans = [];
    const app = await signedIn();
    const plans = () => app.fullLibrary(app.getState()).meal_plans!;
    app.saveMealPlan(null, 'Haferflocken');
    await app.syncNow();
    expect(inAccount('meal_plans')).toMatchObject([{ user_id: user, name: expect.any(String), content: 'Haferflocken', active: true, sort_order: 0 }]);
    app.saveMealPlan(plans()[0], '');
    await app.syncNow();
    expect(mockDb.calls.at(-1)).toMatchObject({ op: 'update', values: { content: '' } });
    expect(mockDb.calls.at(-1)!.values).not.toHaveProperty('name');
    expect(mealPlanOf(app.fullLibrary(app.getState()))).toBeNull();
    app.saveItem('meal_plans', { id: 'b', name: 'Aufbau', content: 'Reis', active: false, order: 1 });
    app.saveMealPlan(plans().find((x) => x.id === 'b')!, 'Reis');
    await app.syncNow();
    expect(inAccount('meal_plans').map((x) => [x.name, x.active])).toEqual([[expect.any(String), false], ['Aufbau', true]]);
    // Während des Bearbeitens hat das Web den Namen geändert.
    const opened = plans().find((x) => x.id === 'b')!;
    Object.assign(inAccount('meal_plans')[1], { name: 'Masse', updated_at: Date.now() + 1000 });
    app.saveMealPlan(opened, 'Reis und Huhn');
    await app.syncNow();
    expect(inAccount('meal_plans')).toHaveLength(2);
    expect(inAccount('meal_plans')[1]).toMatchObject({ name: 'Masse', content: 'Reis und Huhn' });
  });
  describe('mehrere Pläne', () => {
    const plan = (id: string, content: string, active: boolean, sort_order = 0) => ({ id, user_id: user, name: id, content, active, sort_order, updated_at: 5 });
    const change = (id: string, patch: object) => Object.assign(inAccount('meal_plans').find((x) => x.id === id)!, patch, { updated_at: Date.now() + 10 });
    const lib = (app: App) => app.fullLibrary(app.getState());
    const active = () => inAccount('meal_plans').filter((x) => x.active).map((x) => x.content);
    const file = (x: object) => readBackup({ exercises: [], workouts: [], ...x })!;

    it('wird derselbe Plan woanders geändert oder abgewählt, bleibt beides erhalten', async () => {
      mockDb.tables.meal_plans = [plan('a', 'A', true, 2), plan('b', 'B', false, 1), plan('c', 'C', false)];
      const app = await signedIn();
      const opened = planToEdit(lib(app));
      change('a', { active: false, content: 'A im Web' });
      change('b', { active: true });
      await app.syncNow();
      app.saveMealPlan(opened, 'A neu');
      await app.syncNow();
      expect(active()).toEqual(['A neu']);
      expect(inAccount('meal_plans').map((x) => x.content).sort()).toEqual(['A im Web', 'A neu', 'B', 'C']);
    });
    it('offline auf beiden Geräten geändert: Der andere Text bleibt als weiterer Plan', async () => {
      for (const later of [-60_000, 60_000]) {
        mockDisk.clear();
        mockDb.tables.meal_plans = [plan('a', 'A', true)];
        const app = await signedIn();
        app.saveMealPlan(planToEdit(lib(app)), 'A neu');
        Object.assign(inAccount('meal_plans')[0], { content: 'A im Web', updated_at: Date.now() + later });
        await app.syncNow();
        await app.syncNow();
        expect(active()).toEqual([later < 0 ? 'A neu' : 'A im Web']);
        expect(mealPlansOf(lib(app)).map((x) => x.content).sort()).toEqual(['A im Web', 'A neu']);
        expect(app.getState().edits).toEqual([]);
      }
    });
    it('nach dem Leeren gilt der nächste, und das Einlesen bringt den Text zurück', async () => {
      mockDb.tables.meal_plans = [plan('a', 'A', true), plan('b', 'B', false, 1)];
      const app = await signedIn();
      app.saveMealPlan(planToEdit(lib(app)), '');
      await app.syncNow();
      expect(active()).toEqual(['B']);
      const old = file({ mealPlans: [{ id: 'a', content: 'A', active: true }] });
      expect([app.importBackup(old), app.importBackup(old)]).toEqual([1, 0]);
      await app.syncNow();
      expect(active()).toEqual(['B']);
      expect(inAccount('meal_plans').map((x) => [x.name, x.content])).toEqual([['a', 'A'], ['b', 'B']]);
    });
    it('ist der im Konto leer, gilt der neue', async () => {
      mockDb.tables.meal_plans = [plan('a', '', true)];
      const app = await signedIn();
      app.importBackup(file({ mealPlanText: 'Alter Plan' }));
      await app.syncNow();
      expect(active()).toEqual(['Alter Plan']);
      expect([app.importBackup(file({ mealPlanText: 'Alter Plan ' })), app.importBackup(file({ mealPlanText: 'Noch einer' }))]).toEqual([0, 1]);
    });
    it('ein Stand aus einer alten Sicherung überschreibt beim Übernehmen nichts', async () => {
      mockDb.tables.meal_plans = [plan('a', 'Neu und lang', true)];
      mockDb.tables.measurements = [{ id: 'm', user_id: user, date: NOW, weight: 80, updated_at: 5 }, { id: 'n', user_id: user, date: NOW, weight: 60, updated_at: 5 }];
      const guest = boot();
      guest.importBackup(file({ mealPlans: [{ id: 'a', content: 'Alt', active: true }, { id: 'l', content: ' ' }], measurements: [{ id: 'm', date: NOW, weight: 70 }, { id: 'n', date: NOW, weight: 60 }] }));
      guest.saveItem('measurements', { ...lib(guest).measurements!.find((x) => x.id === 'n')!, weight: 71 });
      const app = await signedIn();
      app.adoptGuest();
      await app.syncNow();
      expect(active()).toEqual(['Neu und lang']);
      expect(inAccount('meal_plans').map((x) => x.content)).toEqual(['Neu und lang', 'Alt']);
      expect(inAccount('measurements').map((x) => x.weight)).toEqual([80, 71]);
    });
    it('ohne Konto geschrieben und geleert ist nichts zum Übernehmen', async () => {
      const guest = boot();
      guest.saveMealPlan(null, 'x');
      guest.saveMealPlan(lib(guest).meal_plans![0], '');
      expect((await signedIn()).getState().guestWaiting).toBe(0);
    });
  });
  it('ein Plan ohne Konto kommt dazu, der im Konto gilt weiter', async () => {
    mockDb.tables.meal_plans = [{ id: 'k', user_id: user, name: 'Mein Plan', content: 'Reis', active: true, sort_order: 0, updated_at: 5 }];
    const guest = boot();
    guest.saveMealPlan(null, 'Nudeln');
    const app = await signedIn();
    app.adoptGuest();
    await app.syncNow();
    expect(inAccount('meal_plans').map((x) => [x.content, x.active])).toEqual([['Reis', true], ['Nudeln', false]]);
    expect(mealPlansOf(app.fullLibrary(app.getState())).map((x) => x.content)).toEqual(['Reis', 'Nudeln']);
  });
  it('bewusst gespeicherte Startwerte gelten', async () => {
    const app = await signedIn();
    const start = { calories: 2000, protein: 150, carbs: 200, fat: 70 };
    expect(app.chosenGoals(app.getState())).toBeNull();
    app.saveNutritionGoals(start);
    expect(app.chosenGoals(app.getState())).toEqual(start);
  });
  it('echte, spätere Richtwerte aus dem Web bleiben', async () => {
    const app = await signedIn();
    app.saveNutritionGoals({ calories: 2300, protein: 140, carbs: 275, fat: 70 });
    mockDb.tables.nutrition_goals = [{ user_id: user, calories: 1900, protein: 150, carbs: 200, fat: 50, updated_at: Date.now() + 60_000 }];
    await app.syncNow();
    expect(inAccount('nutrition_goals')).toMatchObject([{ calories: 1900 }]);
  });
  it('Rückgängig überschreibt nicht, was woanders inzwischen geändert wurde', async () => {
    const app = await signedIn();
    const [id] = app.addFoodLogs([oats], today, 'lunch');
    await app.syncNow();
    const log = app.getState().library.nutrition_logs!.find((x) => x.id === id)!;
    app.removeFoodLogs([id]);
    const row = mockDb.tables.nutrition_logs.find((x: any) => x.id === id)!;
    Object.assign(row, { calories: 999, updated_at: Date.now() + 60_000 });
    await app.syncNow();
    app.restoreFoodLog(log);
    await app.syncNow();
    expect(inAccount('nutrition_logs').find((x) => x.id === id)).toMatchObject({ calories: 999 });
  });
  it('Angaben aus dem Rechner bleiben auf dem Gerät und verschwinden beim Abmelden', async () => {
    const app = await signedIn();
    app.storage.saveBody(user, { weight: 80, height: 180, age: 30, sex: 'none' });
    app.storage.saveProducts(user, { 1: 'a' });
    await app.syncNow();
    expect(JSON.stringify(mockDb.calls)).not.toContain('height');
    await app.signOut();
    expect([app.storage.body(user), app.storage.products(user)]).toEqual([{}, {}]);
  });
});
