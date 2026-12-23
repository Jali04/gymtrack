import { router } from 'expo-router';

import { numberText, type Lang } from '../core/format';
import { doseOf, pausedSince, regularity, withActive, type Intakes, type Stock, type Time } from '../core/supplements';
import type { Supplement } from '../core/types';
import { t, type TextKey } from '../lib/i18n';
import { syncSoon } from '../state/account';
import { fullLibrary, getState, saveSupplement } from '../state/store';
import { menu } from '../ui/dialogs';
import type { IconName } from '../ui/kit';
import { shortDay } from './history';
import { shortDate } from './progress';

export const TIME_NAME: Record<Time, TextKey> = {
  morgens: 'timeMorgens', mittags: 'timeMittags', abends: 'timeAbends', vor_training: 'timeVor', nach_training: 'timeNach', egal: 'timeEgal',
};
export const TIME_ICON: Record<Time, IconName> = {
  morgens: 'sunrise.fill', mittags: 'sun.max.fill', abends: 'moon.zzz.fill', vor_training: 'dumbbell.fill', nach_training: 'dumbbell.fill', egal: 'calendar',
};

interface UnitName { stored: string[]; name: TextKey | null; one?: TextKey; spoken?: TextKey }
/** Die Einheit steht als Text in den Daten, auch in der jeweils anderen Sprache. */
const UNITS: UnitName[] = [
  { stored: ['g'], name: null, spoken: 'unitG' },
  { stored: ['mg'], name: null, spoken: 'unitMg' },
  { stored: ['µg'], name: null, spoken: 'unitUg' },
  { stored: ['ml'], name: null, spoken: 'unitMl' },
  { stored: ['Kapseln', 'capsules'], name: 'unitCapsules', one: 'unitCapsule' },
  { stored: ['Tabletten', 'tablets'], name: 'unitTablets', one: 'unitTablet' },
  { stored: ['Tropfen', 'drops'], name: 'unitDrops', one: 'unitDrop' },
  { stored: ['IE', 'IU'], name: 'unitIu', spoken: 'unitIuLong' },
];
const unitOf = (unit: string) => UNITS.find((u) => u.stored.includes(unit));
export function unitText(unit: string, amount?: number): string {
  const known = unitOf(unit);
  const key = amount === 1 ? known?.one ?? known?.name : known?.name;
  return key ? t(key) : unit;
}
export function unitSpoken(unit: string): string {
  const spoken = unitOf(unit)?.spoken;
  return spoken ? `${t(spoken)} (${unitText(unit)})` : unitText(unit);
}
/** Steht so auf Kapseln, nie auf der ganzen Packung */
export const isTiny = (unit: string) => ['mg', 'µg', 'IE', 'IU'].includes(unit);
/** Zur Auswahl. Was schon gespeichert ist, bleibt in seiner Schreibweise. */
export function unitChoices(saved: string | null): string[] {
  const known = UNITS.map((u) => (saved && u.stored.includes(saved) ? saved : u.name ? t(u.name) : u.stored[0]));
  return saved && !known.includes(saved) ? [...known, saved] : known;
}

/** „5 g“, „1 Kapsel“, „1 Messlöffel“ */
export function amountText(amount: number | string | null, unit: string | null, lang: Lang): string {
  if (amount == null || amount === '') return '';
  const n = Number(amount);
  return [Number.isFinite(n) ? numberText(n, lang, 4) : String(amount), unit && unitText(unit, n)].filter(Boolean).join(' ');
}
export const doseText = (s: Supplement, lang: Lang) => amountText(s.dose.amount, s.dose.unit, lang);

/** 0 = Sonntag in den Daten, hier beginnt die Woche am Montag. */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const dayName = (day: number) => shortDay((day + 6) % 7);

export function planText({ plan }: Supplement): string {
  if (plan.frequency === 'weekdays') return WEEK.filter((d) => plan.days?.includes(d)).map(dayName).join(', ');
  return plan.frequency === 'every_x_days' && plan.every && plan.every > 1 ? t('everyDays', { n: plan.every }) : t('daily');
}

/** Nur wenn es knapp wird, sonst lenkt es ab. */
export function shortageText(stock: Stock | null): string {
  if (!stock || stock.level === 'ok') return '';
  if (stock.level !== 'low') return t(stock.level === 'empty' ? 'stockEmpty' : 'stockLast');
  return stock.days === 1 ? t('stockDay') : t('stockDays', { n: stock.days! });
}
export function stockText(s: Supplement, stock: Stock | null, lang: Lang): string {
  if (!stock) return '';
  const amount = amountText(stock.rest, s.dose.unit, lang);
  return shortageText(stock) || (stock.days ? t('stockLeftDays', { amount, n: stock.days }) : t('stockLeft', { amount }));
}

export function regularityText(s: Supplement, taken: Intakes, today: string): string {
  const r = regularity(s, taken, today);
  if (!r) return '';
  return t(s.plan.frequency === 'every_x_days' ? 'takenOften' : 'takenRegularly', { n: r.taken, of: r.of });
}

export function pausedText(s: Supplement): string {
  const since = pausedSince(s);
  return since ? t('pausedSince', { date: shortDate(since) }) : t('paused');
}

export const openSupplement = (id?: string) => router.push({ pathname: '/supplement/edit', params: id ? { id } : {} });
export const openRefill = (id: string) => router.push({ pathname: '/supplement/refill', params: { id } });

export function setActive(id: string, active: boolean) {
  const s = fullLibrary(getState()).supplements?.find((x) => x.id === id);
  if (s) saveSupplement(s, withActive(s, active));
  syncSoon();
}

export function supplementMenu(s: Supplement, onActive: (active: boolean) => void) {
  menu(s.name, [
    // Bei freiem Text wie „1 Messlöffel“ lässt sich nicht mitzählen.
    ...(doseOf(s) ? [{ label: t('refill'), onPress: () => openRefill(s.id) }] : []),
    { label: t('edit'), onPress: () => openSupplement(s.id) },
    // An Tagen vor der Pause steht es auch pausiert in der Liste.
    { label: t(s.state.active ? 'pauseIt' : 'resumeIt'), onPress: () => onActive(!s.state.active) },
  ]);
}
