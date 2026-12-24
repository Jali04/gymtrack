import type { Food, GoalValues } from './types';

const food = (id: string, name: string, calories: number, protein: number, carbs: number, fat: number): Food => ({
  id, name, per: { calories, protein, carbs, fat, size: 100 }, custom: false,
});
/** Startliste der Web-App (DEFAULT_FOODS in js/db.js) */
export const START_FOODS: Food[] = [
  food('f1', 'Haferflocken', 370, 13, 59, 7),
  food('f2', 'Hähnchenbrust (roh)', 110, 23, 0, 1.5),
  food('f3', 'Magerquark', 68, 12, 4, 0.2),
  food('f4', 'Vollei (Größe M)', 143, 12.5, 0.7, 9.9),
  food('f5', 'Whey Protein', 375, 78, 6, 4),
  food('f6', 'Reis (ungekocht)', 350, 7, 77, 0.6),
  food('f7', 'Erdnussbutter', 620, 25, 13, 50),
  food('f8', 'Banane', 90, 1.1, 20, 0.2),
];

/** Diese Richtwerte legt die Web-App bei jedem neuen Konto ab. Niemand hat sie ausgesucht. */
const START_GOALS: GoalValues = { calories: 2000, protein: 150, carbs: 200, fat: 70 };
export const isStartGoals = (goals: GoalValues) => (Object.keys(START_GOALS) as (keyof GoalValues)[]).every((k) => goals[k] === START_GOALS[k]);
