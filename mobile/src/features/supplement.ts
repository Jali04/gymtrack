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
  morgens: 'sunrise.fill', mittags: 'sun.max.fill', abends: 'moon.zzz.fill', vor_training: 'dumbbell.fill', nach_training: 'dumbbell.fill', egal: 'timer',
};

/** „5 g“, „1 Kapsel“, „1 Messlöffel“ */
export function amountText(amount: number | string | null, unit: string | null, lang: Lang): string {
  const one = Number(amount) === 1;
  const name = one && unit === t('unitCapsules') ? t('unitCapsule') : one && unit === t('unitTablets') ? t('unitTablet') : unit;
  const n = amount == null || amount === '' ? '' : Number.isFinite(Number(amount)) ? numberText(Number(amount), lang, 4) : String(amount);
  return [n, n && name].filter(Boolean).join(' ');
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
  if (stock.level === 'empty') return t('stockEmpty');
  return stock.days! > 1 ? t('stockDays', { n: stock.days! }) : stock.days === 1 ? t('stockDay') : t('stockLast');
}
export function stockText(s: Supplement, stock: Stock | null, lang: Lang): string {
  if (!stock) return '';
  return shortageText(stock) || t('stockLeft', { amount: amountText(stock.rest, s.dose.unit, lang) });
}

export function regularityText(s: Supplement, taken: Intakes, today: string): string {
  const r = regularity(s, taken, today);
  if (!r) return '';
  return t(s.plan.frequency === 'every_x_days' ? 'takenOften' : r.of === 1 ? 'takenRegularlyDay' : 'takenRegularly', { n: r.taken, of: r.of });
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

export function supplementMenu(s: Supplement, onPause: () => void) {
  menu(s.name, [
    // Bei freiem Text wie „1 Messlöffel“ lässt sich nicht mitzählen.
    ...(doseOf(s) ? [{ label: t('refill'), onPress: () => openRefill(s.id) }] : []),
    { label: t('edit'), onPress: () => openSupplement(s.id) },
    { label: t('pauseIt'), onPress: onPause },
  ]);
}
