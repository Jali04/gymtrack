import { repsLeft } from '../core/effort';
import { entryType } from '../core/exercises';
import { clock, numberText, weightText, type Lang, type Unit } from '../core/format';
import { isSportEntry, unitTexts } from '../core/sports';
import type { Mobility } from '../core/workout';
import type { IntervalSet, Library, Target, Workout, WorkoutEntry, WorkoutSet } from '../core/types';
import { locale, t } from '../lib/i18n';

export const timeText = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
export const dayText = (w: Workout) =>
  new Date(w.startTime).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'long' });

// Irgendein Montag. Die Wochentage zählen hier ab Montag = 0.
const weekday = (day: number, style: 'short' | 'long') => new Date(2024, 0, 1 + day).toLocaleDateString(locale(), { weekday: style });
export const shortDay = (day: number) => weekday(day, 'short');
export const longDay = (day: number) => weekday(day, 'long');

export const monthText = (w: Workout) =>
  new Date(w.startTime).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });

export { minutesOf } from '../core/past';

/** „3 × 8–12“ */
export function targetText({ sets, repsMin, repsMax }: Target): string {
  const reps = !repsMax ? '' : repsMin === repsMax ? `${repsMax}` : `${repsMin}–${repsMax}`;
  if (!sets) return `${reps} ${t('reps')}`;
  return reps ? `${sets} × ${reps}` : `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')}`;
}

export function intervalText(s: IntervalSet): string {
  const rest = Number(s.restSec) ? ` / ${clock(Number(s.restSec))}` : '';
  return `${t('intervals')}: ${Number(s.rounds) || 0} × ${clock(Number(s.workSec) || 0)}${rest}`;
}

function leftText(s: WorkoutSet, lang: Lang): string {
  const left = repsLeft(s);
  return left == null ? '' : t('effortLeft', { n: left >= 4 ? '4+' : numberText(left, lang) });
}

/** „12 Min. Mobility“, bei Übungen ohne Zeit „3 Sätze Mobility“ */
export function mobilityText({ minutes, sets }: Mobility): string {
  const setsPart = sets ? `${sets} ${t(sets === 1 ? 'mobilitySetLabel' : 'mobilitySetsLabel')}` : '';
  if (!minutes) return setsPart;
  return setsPart ? `${minutes} ${t('minutesShort')} + ${setsPart}` : `${minutes} ${t('mobilityLabel')}`;
}

export function setText(library: Library, entry: WorkoutEntry, s: WorkoutSet, unit: Unit, lang: Lang): string {
  const load = s.weight ? `${weightText(s.weight, unit, lang)} ${unit}` : '';
  switch (entryType(library, entry)) {
    case 'cardio':
      return [s.km ? `${numberText(Number(s.km), lang)} km` : '', s.time ?? '', s.pace ? `${s.pace} /km` : '']
        .filter(Boolean).join(' · ');
    case 'stretch':
      return `${numberText(Number(s.minutes) || 0, lang)} ${t('minutesShort')}`;
    case 'isometric':
      return [load, clock(Number(s.secs) || 0)].filter(Boolean).join(' · ');
    case 'time':
      return [clock(Number(s.secs) || 0), ...(isSportEntry(entry) ? unitTexts(entry, lang) : [])].join(' · ');
    default:
      return [load ? `${load} × ${s.reps ?? 0}` : `${s.reps ?? 0} ${t('reps')}`, leftText(s, lang)].filter(Boolean).join(' · ');
  }
}
