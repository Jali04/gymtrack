import { router } from 'expo-router';
import { AccessibilityInfo } from 'react-native';

import { numberText, type Lang } from '../core/format';
import { isQuick, isUnclear, type Meal } from '../core/nutrition';
import { ownFood, type FoundFood, type Products } from '../core/open-food';
import type { Food, FoodEntry, Library, Nutrients } from '../core/types';
import { locale, t, type TextKey } from '../lib/i18n';
import type { IconName } from '../ui/kit';

export const MEAL_NAME: Record<Meal, TextKey> = { breakfast: 'mealBreakfast', lunch: 'mealLunch', dinner: 'mealDinner', snack: 'mealSnack' };
export const MEAL_ICON: Record<Meal, IconName> = { breakfast: 'sunrise.fill', lunch: 'sun.max.fill', dinner: 'moon.zzz.fill', snack: 'leaf.fill' };
export const NUTRIENT_NAME = { calories: 'calories', protein: 'protein', carbs: 'carbs', fat: 'fat' } satisfies Record<keyof Nutrients, TextKey>;

/** „1.450“ */
export const whole = (n: number) => Math.round(n).toLocaleString(locale());
export const kcalText = (n: number) => `${whole(n)} kcal`;

/** Einheiten der Web-App. Neu eingetragen wird hier immer in Gramm. */
const UNITS: Record<string, TextKey> = { pcs: 'unitPieces', tbsp: 'unitTbsp', tsp: 'unitTsp', portion: 'unitPortion' };

/** „150 g“, „2 Stück (120 g)“, leer bei „nur Kalorien“ */
export function portionText(e: FoodEntry, lang: Lang): string {
  if (isQuick(e)) return '';
  const grams = `${numberText(e.grams, lang, 1)} g`;
  if (!e.amount || !e.unit || e.unit === 'g') return grams;
  if (e.unit === 'ml' || e.unit === 'kg') return `${numberText(e.amount, lang)} ${e.unit}`;
  const unit = UNITS[e.unit];
  return unit ? `${numberText(e.amount, lang)} ${t(unit)} (${grams})` : grams;
}

export const foodText = (x: Food): string => (isUnclear(x) ? t('foodUnclear') : t('per100', { kcal: kcalText(x.per.calories) }));

/** Erst wenn die Seite zu ist, sonst geht die Ansage im Wechsel unter. */
export const announceAdded = (name: string) => setTimeout(() => AccessibilityInfo.announceForAccessibility(t('foodAdded', { name })), 800);

/** Tag und Mahlzeit, zu denen eingetragen wird */
export interface Slot {
  day: string;
  meal: Meal;
}
export const openAdd = (slot: Slot) => router.push({ pathname: '/nutrition/add', params: { ...slot } });
export const openAmount = (slot: Slot, from: { food: string } | { log: string } | { again: string }) => router.push({ pathname: '/nutrition/amount', params: { ...slot, ...from } });
export const openQuick = (slot: Slot, from: { log?: string; again?: string } = {}) => router.push({ pathname: '/nutrition/quick', params: { ...slot, ...from } });
export const openFood = (params: { id?: string; name?: string } & Partial<Slot>) => router.push({ pathname: '/nutrition/food', params });
export const openScan = (slot: Slot) => router.push({ pathname: '/nutrition/scan', params: { ...slot } });

/** Was online gefunden wurde. Schon einmal übernommen geht es gleich zur Menge, sonst zuerst zum Prüfen. */
export function openFound(lib: Library, products: Products, slot: Slot, food: FoundFood, replace = false) {
  const { name, per, code } = food;
  const mine = ownFood(lib, products, food);
  const go = replace ? router.replace : router.push;
  if (mine) return go({ pathname: '/nutrition/amount', params: { ...slot, food: mine.id } });
  const values = Object.fromEntries(Object.entries(per).filter(([, n]) => n != null).map(([k, n]) => [k, String(n)]));
  return go({ pathname: '/nutrition/food', params: { ...slot, ...values, name, found: '1', ...(code && { code }) } });
}
