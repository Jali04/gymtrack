// Ernährung: Mahlzeiten eines Tages, Summen, Lebensmittel und Richtwerte.
// Gespeichert wird wie in js/nutrition.js, siehe tests/nutrition.test.ts.
import { DAY_MS, dayTime, shiftDay } from './ease';
import { fold } from './exercises';
import type { Lang } from './format';
import { isStartGoals } from './start-foods';
import { parseAmount } from './supplements';
import type { Food, FoodEntry, FoodLog, GoalValues, Library, MealPlan, Nutrients } from './types';

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type Meal = (typeof MEALS)[number];
/** Ohne Angabe zeigt auch die Web-App einen Eintrag als Snack. */
export const mealOf = (x: FoodLog): Meal => MEALS.find((m) => m === x.meal) ?? 'snack';
/** Vorauswahl nach Uhrzeit, wie in der Web-App */
export const mealAt = (hour: number): Meal => (hour < 5 || hour >= 18 ? 'dinner' : hour < 11 ? 'breakfast' : hour < 15 ? 'lunch' : 'snack');

export const MAX_GRAMS = 5000;
export const MAX_KCAL = 5000;

/* ---- Tag ---- */

// Einträge werden nie verändert, nur ersetzt. Je Fassung genügt ein Durchgang.
const byDay = new WeakMap<FoodLog[], Map<string, FoodLog[]>>();
export function logsOn(lib: Library, day: string): FoodLog[] {
  const logs = lib.nutrition_logs;
  if (!logs) return [];
  let days = byDay.get(logs);
  if (!days) {
    days = new Map();
    for (const x of logs) days.set(x.date, [...(days.get(x.date) ?? []), x]);
    byDay.set(logs, days);
  }
  return days.get(day) ?? [];
}

export function sumOf(logs: FoodLog[]): Nutrients {
  const sum = { calories: 0, protein: 0, carbs: 0, fat: 0 };
  for (const { entry } of logs) for (const key of NUTRIENTS) sum[key] += entry[key];
  return sum;
}
export const NUTRIENTS = ['calories', 'protein', 'carbs', 'fat'] as const;
export const MACROS = ['protein', 'carbs', 'fat'] as const;

/** Nur Kalorien eingetragen: Gewicht, Kohlenhydrate und Fett sind unbekannt. */
export const isQuick = (e: FoodEntry) => !(e.grams > 0);

/* ---- Eiweißwoche ---- */

/** Ein Schnelleintrag ohne Eiweiß: Ob es 0 g waren oder nur nichts eingetragen wurde, weiß die App nicht. */
const lacksProtein = (e: FoodEntry) => isQuick(e) && !(e.protein > 0);

export interface ProteinDay {
  day: string;
  grams: number;
  /** Etwas eingetragen */
  logged: boolean;
  /** Mindestens ein Eintrag ohne Angabe: Es waren `grams` oder mehr. */
  atLeast: boolean;
}
export interface ProteinWeek {
  days: ProteinDay[];
  /** Aus `counted` Tagen. null, solange es zu wenige sind. */
  average: { grams: number; counted: number } | null;
}

/** Ab so vielen Tagen sagt ein Durchschnitt etwas aus. */
export const MIN_AVERAGE_DAYS = 4;

/** Taugt für den Durchschnitt: mindestens zwei Mahlzeiten und 1000 kcal, davon höchstens ein Zehntel ohne Angabe zum Eiweiß. */
function isTelling(logs: FoodLog[]): boolean {
  const { calories } = sumOf(logs);
  const unknown = sumOf(logs.filter((x) => lacksProtein(x.entry))).calories;
  return calories >= 1000 && new Set(logs.map(mealOf)).size >= 2 && unknown <= 0.1 * calories;
}

/** Die sieben Tage mit `day`, von heute an in festen Siebenern zurück: So bleibt die Woche stehen, wenn man darin einen Tag wählt. Der heutige Tag läuft noch und zählt nicht zum Durchschnitt. */
export function proteinWeek(lib: Library, day: string, today: string): ProteinWeek {
  const ago = Math.round((dayTime(today) - dayTime(day)) / DAY_MS);
  const last = shiftDay(today, -7 * Math.floor(ago / 7));
  const keys = [-6, -5, -4, -3, -2, -1, 0].map((n) => shiftDay(last, n));
  const telling = keys.filter((key) => key < today).map((key) => logsOn(lib, key)).filter(isTelling);
  return {
    days: keys.map((key) => {
      const logs = logsOn(lib, key);
      return { day: key, grams: sumOf(logs).protein, logged: logs.length > 0, atLeast: logs.some((x) => lacksProtein(x.entry)) };
    }),
    average: telling.length < MIN_AVERAGE_DAYS ? null
      : { grams: telling.reduce((sum, logs) => sum + sumOf(logs).protein, 0) / telling.length, counted: telling.length },
  };
}

/** Was sich in eine leere Mahlzeit übernehmen lässt */
export const dayBefore = (lib: Library, day: string, meal: Meal): FoodLog[] => logsOn(lib, shiftDay(day, -1)).filter((x) => mealOf(x) === meal);

/** Dieselbe Menge noch einmal, mit den heutigen Werten des Lebensmittels. Bei zweien mit demselben Namen gilt der Eintrag. */
export function againEntry(lib: Library, entry: FoodEntry): FoodEntry {
  const [food, twin] = foodsNamed(lib, entry.name);
  if (isQuick(entry) || !food || twin || isUnclear(food)) return entry;
  const { calories, protein, carbs, fat } = portion(entry.name, { ...food.per, grams: 100 }, entry.grams);
  return { ...entry, calories, protein, carbs, fat };
}

/** Jedes Lebensmittel einmal, mit der zuletzt gegessenen Menge */
export function recentOf(lib: Library, search = '', max = 20): FoodLog[] {
  const seen = new Set<string>();
  const query = fold(search);
  return [...(lib.nutrition_logs ?? [])]
    .sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0))
    .filter(({ entry }) => {
      const name = fold(entry.name);
      if (seen.has(name) || !name.includes(query)) return false;
      seen.add(name);
      return true;
    })
    .slice(0, max);
}

/* ---- Mengen ---- */

const tenth = (n: number) => Math.round(n * 10) / 10;

/** Werte für `grams`, ausgehend von den Werten für `from.grams`. Gerundet wie in der Web-App. */
export function portion(name: string, from: Nutrients & { grams: number }, grams: number): FoodEntry {
  const f = grams / from.grams;
  return {
    name, calories: Math.round(from.calories * f), protein: tenth(from.protein * f), carbs: tenth(from.carbs * f), fat: tenth(from.fat * f),
    grams, amount: grams, unit: 'g',
  };
}

export const quickEntry = (name: string, calories: number, protein: number): FoodEntry => ({
  name, calories: Math.round(calories), protein: tenth(protein), carbs: 0, fat: 0, grams: 0, amount: null, unit: 'g',
});

const PIECES: [RegExp, number][] = [
  [/(^|\s)(voll|hühner)?(ei|eier|eggs?)(\s|$|\()/, 60],
  [/banan/, 120],
  [/(^|\s)(apfel|äpfel|apples?)(\s|$)/, 150],
  [/(^|\s)(scheiben?|slices?)(\s|$)/, 35],
  [/(^|\s)(tomaten?|tomato(es)?)(\s|$)/, 80],
  [/(^|\s)(kartoffeln?|potato(es)?)(\s|$)/, 100],
];
/** Hier ist ein Stück etwas anderes als die Frucht oder das Ei im Namen. */
const NOT_WHOLE = /chips|brot|bread|kuchen|cake|pie\b|saft|juice|milch|milk|nudeln|noodles|cherry|kirsch|cocktail|getrocknet|dried|pulver|powder|mus\b|suppe|soup|salat|salad/;
/** Was ein Stück ungefähr wiegt, wenn es sich am Namen erkennen lässt. Gewichte wie in der Web-App. */
export function pieceWeight(name: string): number | null {
  const text = name.toLowerCase();
  const slices = /(^|\s)(scheiben?|slices?)(\s|$)/.test(text);
  if (NOT_WHOLE.test(text) && !slices) return null;
  return PIECES.find(([re]) => re.test(text))?.[1] ?? null;
}

/** Wie parseAmount, aber null ist erlaubt. */
export const parseValue = (text: string, lang: Lang, max: number): number | null => (/^0+([.,]0*)?$/.test(text.trim()) ? 0 : parseAmount(text, lang, max));

/* ---- Lebensmittel ---- */

export function foodsOf(lib: Library, search = ''): Food[] {
  const query = fold(search);
  const starts = (x: Food) => fold(x.name).startsWith(query);
  return (lib.food_library ?? [])
    .filter((x) => fold(x.name).includes(query))
    .sort((a, b) => Number(starts(b)) - Number(starts(a)) || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
}
export const foodsNamed = (lib: Library, name: string) => (lib.food_library ?? []).filter((x) => fold(x.name) === fold(name));
export const foodNamed = (lib: Library, name: string): Food | undefined => foodsNamed(lib, name)[0];

/**
 * Die Web-App merkt sich „Stück“, fragt die Werte aber je nach Weg je Stück oder je 100 g ab.
 * Was gemeint war, weiß nur, wer es eingetragen hat.
 */
export const isUnclear = (x: Food) => x.per.size === 1;

/** Von den Werten eines Stücks zu denen von 100 g */
export function per100(piece: Nutrients, grams: number): Nutrients {
  const { calories, protein, carbs, fat } = portion('', { ...piece, grams }, 100);
  return { calories, protein, carbs, fat };
}

export type FoodProblem = 'kcalTooHigh' | 'tooMuch' | 'mismatch';
/** Werte je 100 g. `mismatch` kann stimmen, etwa bei Alkohol oder vielen Ballaststoffen. */
export function foodProblem({ calories, protein, carbs, fat }: Nutrients): FoodProblem | null {
  if (calories > 902) return 'kcalTooHigh';
  // Gerundete Angaben dürfen etwas über 100 g ergeben.
  if (protein + carbs + fat > 102) return 'tooMuch';
  const sum = macroKcal({ protein, carbs, fat });
  return Math.abs(sum - calories) > Math.max(30, 0.25 * Math.max(sum, calories)) ? 'mismatch' : null;
}

export const macroKcal = ({ protein, carbs, fat }: Omit<Nutrients, 'calories'>) => 4 * protein + 4 * carbs + 9 * fat;

/* ---- Richtwerte ---- */

/** null, solange nichts festgelegt ist. Startwerte zählen nur, wenn sie hier jemand gespeichert hat (`chosen`). */
export function goalsOf(lib: Library, chosen = false): GoalValues | null {
  const goals = lib.nutrition_goals?.[0]?.goals;
  if (!goals || !(goals.calories > 0) || (!chosen && isStartGoals(goals))) return null;
  return goals;
}

/* ---- Ernährungsplan ---- */

export const hasPlanText = (x: MealPlan) => !!x.content.trim();

/** Alle mit Text, der geltende zuerst: der aktive, sonst der erste. Sind durch zwei Geräte mehrere aktiv, gilt der jüngste. */
export function mealPlansOf(lib: Pick<Library, 'meal_plans'>): MealPlan[] {
  const plans = (lib.meal_plans ?? []).filter(hasPlanText).sort((a, b) => a.order - b.order);
  const active = plans.filter((x) => x.active).sort((a, b) => (b.updated_at ?? 0) - (a.updated_at ?? 0));
  const current = active[0] ?? plans[0];
  return current ? [current, ...plans.filter((x) => x !== current)] : [];
}
export const mealPlanOf = (lib: Pick<Library, 'meal_plans'>): MealPlan | null => mealPlansOf(lib)[0] ?? null;

/** Was beim Bearbeiten geöffnet wird: Ein geleerter Plan wird weiterverwendet, statt einen zweiten anzulegen. */
export const planToEdit = (lib: Library): MealPlan | null =>
  mealPlanOf(lib) ?? lib.meal_plans?.find((x) => x.active) ?? lib.meal_plans?.[0] ?? null;
