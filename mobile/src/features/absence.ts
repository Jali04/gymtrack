import { daysBetween, dayKey, dayTime, lastDay } from '../core/ease';
import type { Absence, AbsenceMode } from '../core/types';
import { locale, t, type TextKey } from '../lib/i18n';
import type { IconName } from '../ui/kit';
import type { Theme } from '../ui/theme';

export const ABSENCE_ICON: Record<AbsenceMode, IconName> = { sick: 'bed.double.fill', vacation: 'sun.max.fill', travel: 'sun.max.fill', deload: 'leaf.fill' };
export const ABSENCE_NAME: Record<AbsenceMode, TextKey> = { sick: 'sick', vacation: 'vacation', travel: 'travel', deload: 'deload' };

export const ABSENCE_COLOR: Record<AbsenceMode, keyof Theme> = { sick: 'red', vacation: 'blue', travel: 'blue', deload: 'teal' };

export const dateText = (day: string) => new Date(dayTime(day)).toLocaleDateString(locale(), {
  day: 'numeric', month: 'short', ...(day.slice(0, 4) !== dayKey(Date.now()).slice(0, 4) && { year: 'numeric' }),
});

/** „3. Dezember bis 9. Dezember · 7 Tage“ oder „Seit 3. Dezember“ */
export function rangeText(a: Absence): string {
  if (a.to == null && a.mode !== 'deload') return t('since', { date: dateText(a.from) });
  const end = lastDay(a);
  if (end === a.from) return dateText(end);
  return `${t('fromTo', { from: dateText(a.from), to: dateText(end) })} · ${t('daysCount', { n: daysBetween(a.from, end) + 1 })}`;
}

export const isRunning = (a: Absence) => a.from <= dayKey(Date.now()) && dayKey(Date.now()) <= lastDay(a);
