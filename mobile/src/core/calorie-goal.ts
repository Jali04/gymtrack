// Schätzt Richtwerte für Kalorien und Nährstoffe: Mifflin-St Jeor mal Aktivität.
import type { GoalValues } from './types';

export const SEXES = ['male', 'female', 'none'] as const;
export const ACTIVITIES = ['low', 'light', 'medium', 'high'] as const;
export const AIMS = ['maintain', 'lose', 'gain'] as const;
export type Sex = (typeof SEXES)[number];
export type Activity = (typeof ACTIVITIES)[number];
export type Aim = (typeof AIMS)[number];

export interface BodyData {
  weight: number;
  height: number;
  age: number;
  sex: Sex;
  activity: Activity;
  aim: Aim;
  /** Beim Abnehmen: kleineres Defizit */
  slow: boolean;
}
export const AGE_RANGE = [18, 100] as const;
export const WEIGHT_LIMITS = [35, 300] as const;
export const HEIGHT_RANGE = [130, 220] as const;

const SEX_TERM: Record<Sex, number> = { male: 5, female: -161, none: -78 };
const FACTOR: Record<Activity, number> = { low: 1.2, light: 1.375, medium: 1.55, high: 1.725 };

/** Darunter speichert die App nichts. */
export const LOWEST_KCAL = 800;
/** Darunter wird es schwer, genug Nährstoffe zu bekommen. Ohne Angabe gilt der höhere Wert. */
export const minKcal = (sex: Sex) => (sex === 'female' ? 1200 : 1500);

export const bmi = (weight: number, height: number) => weight / (height / 100) ** 2;
/** Was vor dem Speichern zu sagen ist: gar nicht, nur nach Rückfrage oder ohne Weiteres (null) */
export const goalProblem = (calories: number, sex: Sex = 'none') => (calories < LOWEST_KCAL ? 'tooLow' : calories < minKcal(sex) ? 'low' : null);
/** Mit Untergewicht rechnet die App kein Defizit aus. */
export const canLose = ({ weight, height }: Pick<BodyData, 'weight' | 'height'>) => bmi(weight, height) >= 18.5;
/** Nahe am Untergewicht höchstens das kleine Defizit */
export const loseCarefully = ({ weight, height }: Pick<BodyData, 'weight' | 'height'>) => bmi(weight, height) < 20;

export interface Suggestion {
  goals: GoalValues;
  /** Geschätzter Verbrauch */
  burned: number;
  /** Das Ziel wurde angehoben, damit es nicht unter Grundumsatz oder Mindestmenge fällt. */
  raised: boolean;
  /** Abnehmen gewählt, aber fast kein Defizit möglich */
  holds: boolean;
}

const round10 = (n: number) => Math.round(n / 10) * 10;

export function suggestGoals(b: BodyData): Suggestion {
  const base = 10 * b.weight + 6.25 * b.height - 5 * b.age + SEX_TERM[b.sex];
  const burned = base * FACTOR[b.activity];
  const lose = b.aim === 'lose' && canLose(b);
  const floor = Math.ceil(Math.max(base, minKcal(b.sex)) / 10) * 10;
  const wanted = round10(burned - (loseCarefully(b) ? Math.min(300, 0.1 * burned) : Math.min(b.slow ? 300 : 500, 0.2 * burned)));
  const calories = b.aim === 'gain' ? round10(burned + Math.min(300, 0.1 * burned))
    : !lose || floor >= burned ? round10(burned)
    : Math.max(wanted, floor);
  return { goals: { calories, ...macros(calories, b, lose) }, burned: round10(burned), raised: lose && calories > wanted, holds: lose && burned - calories < 100 };
}

function macros(calories: number, { weight, height }: BodyData, lose: boolean) {
  // Bei hohem Gewicht zählt höchstens das Gewicht bei BMI 30.
  const kg = Math.min(weight, 30 * (height / 100) ** 2);
  const carbsFor = (protein: number, fat: number) => Math.max(0, Math.round((calories - 4 * protein - 9 * fat) / 4));
  let protein = Math.round(kg * (lose ? 2 : 1.8));
  let fat = Math.round(Math.max(0.9 * kg, (0.2 * calories) / 9));
  // Unter 130 g Kohlenhydraten zuerst beim Fett sparen, dann beim Eiweiß.
  if (carbsFor(protein, fat) < 130) fat = Math.round(Math.max(0.7 * kg, (0.2 * calories) / 9));
  if (carbsFor(protein, fat) < 130) protein = Math.round(1.6 * kg);
  return { protein, carbs: carbsFor(protein, fat), fat };
}
