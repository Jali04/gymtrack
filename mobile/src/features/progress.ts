import { clock, numberText, weightIn, weightText, type Lang, type Unit } from '../core/format';
import type { PersonalRecord } from '../core/workout';
import type { ExerciseBest, Level, Metric, Point } from '../core/progress';
import { locale, t, type TextKey } from '../lib/i18n';

export const METRIC_NAME: Record<Metric, TextKey> = {
  e1rm: 'metricE1rm', weight: 'bestWeight', load: 'metricLoad', reps: 'metricReps', added: 'metricAdded', secs: 'metricSecs', km: 'metricKm', minutes: 'metricMinutes',
};

export const BEST_NAME: Record<ExerciseBest['kind'], TextKey> = {
  weight: 'bestWeight', e1rm: 'metricE1rm', reps: 'metricReps', secs: 'metricSecs', km: 'metricKm', minutes: 'metricMinutes', pace: 'bestPace',
};

export const LEVEL_NAME: Record<Level, TextKey> = {
  none: 'levelNone', low: 'levelLow', solid: 'levelSolid', high: 'levelHigh', veryHigh: 'levelVeryHigh',
};

/** „82,5 kg“, „12 Wdh.“, „1:15“, „5,2 km“ */
export function valueText(kind: Metric | ExerciseBest['kind'], value: number, unit: Unit, lang: Lang): string {
  switch (kind) {
    case 'e1rm':
    case 'load':
      // Geschätzt oder groß: Nachkommastellen würden Genauigkeit vortäuschen.
      return `${Math.round(weightIn(value, unit))} ${unit}`;
    case 'weight':
    case 'added':
      return `${weightText(value, unit, lang)} ${unit}`;
    case 'reps':
      return `${value} ${t('reps')}`;
    case 'secs':
      return clock(value);
    case 'km':
      return `${numberText(value, lang)} km`;
    case 'minutes':
      return `${Math.round(value)} ${t('minutesShort')}`;
    case 'pace':
      return `${clock(value)} /km`;
  }
}

export const recordText = (r: PersonalRecord, value: number, unit: Unit, lang: Lang) =>
  `${valueText(r.kind, value, unit, lang)}${r.kind === 'e1rm' ? ` ${t('estimated1rm')}` : ''}`;

/** „22. Dez.“, in anderen Jahren mit Jahr */
export function shortDate(time: number): string {
  const d = new Date(time);
  const year = d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const };
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...year });
}

/** „22. Dez.“, für die letzten Wochen: Da ist das Jahr auch im Januar klar. */
export const recentDate = (time: number) => new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });

/** Kurz genug für eine Zeile in der Liste */
export const METRIC_SHORT: Record<Metric, TextKey> = { ...METRIC_NAME, e1rm: 'metricE1rmShort', load: 'metricLoadShort', reps: 'metricRepsShort' };

export const setsText = (n: number, lang: Lang) => (n === 1 ? t('setsPerWeekOne') : t('setsPerWeek', { n: numberText(n, lang) }));

export const chartPoints = (points: Point[]) => points.map(({ time, value, eased }) => ({ time, value, pale: eased }));

/** Eine Nachkommastelle: Genauer ist keine Waage zu Hause. */
export const bodyWeightNumber = (kg: number, unit: Unit, lang: Lang) => numberText(weightIn(kg, unit), lang, 1);
export const bodyWeightText = (kg: number, unit: Unit, lang: Lang) => `${bodyWeightNumber(kg, unit, lang)} ${unit}`;
