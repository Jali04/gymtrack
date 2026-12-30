import type { Block, Field } from '../core/sports';
import { isUnit, unitOf, unitTexts } from '../core/sports';
import { clock, type Lang } from '../core/format';
import type { Workout, WorkoutEntry } from '../core/types';
import { t, type TextKey } from '../lib/i18n';
import type { IconName } from '../ui/kit';

/** Schlüssel, wie sie in der Datenbank stehen. Dazukommen darf etwas, umbenannt wird nichts. */
export const SPORT_ICONS = {
  climbing: 'figure.climbing', boxing: 'figure.boxing', martial: 'figure.martial.arts', swimming: 'figure.pool.swim', cycling: 'figure.outdoor.cycle',
  hiking: 'figure.hiking', football: 'soccerball', basketball: 'basketball.fill', volleyball: 'volleyball.fill', tennis: 'tennis.racket',
  rowing: 'figure.rower', skiing: 'figure.skiing.downhill', dance: 'figure.dance', yoga: 'figure.yoga', other: 'figure.mixed.cardio',
} as const satisfies Record<string, IconName>;
export type SportIcon = keyof typeof SPORT_ICONS;
export const SPORT_ICON_NAME: Record<SportIcon, TextKey> = {
  climbing: 'iconClimbing', boxing: 'iconBoxing', martial: 'iconMartial', swimming: 'iconSwimming', cycling: 'iconCycling', hiking: 'iconHiking', football: 'iconFootball',
  basketball: 'iconBasketball', volleyball: 'iconVolleyball', tennis: 'iconTennis', rowing: 'iconRowing', skiing: 'iconSkiing', dance: 'iconDance', yoga: 'iconYoga', other: 'iconOther',
};
export const sportIcon = (key: unknown): IconName => (typeof key === 'string' && Object.hasOwn(SPORT_ICONS, key) ? SPORT_ICONS[key as SportIcon] : SPORT_ICONS.other);

export const BLOCK_NAME: Record<Block, TextKey> = { distance: 'runDistance', rounds: 'blockRounds', counter: 'blockCounter', grade: 'blockGrade', focus: 'blockFocus' };
export const fieldName = (field: Field) => (field.kind === 'counter' ? field.name! : t(BLOCK_NAME[field.kind]));
/** Mit allem, was man vor dem Übernehmen wissen will: „Strecke (km)“, „Schwerpunkt (Technik, Sparring)“ */
export const fieldLong = (field: Field) => `${fieldName(field)}${field.kind === 'distance' ? ` (${field.unit})` : field.kind === 'focus' ? ` (${field.options!.join(', ')})` : ''}`;

/** „1:05:00 · 8 Runden · Anstrengung 7/10“ */
export const entryDetails = (entry: WorkoutEntry, lang: Lang, effort = true): string[] => [clock(unitOf(entry).secs), ...unitTexts(entry, lang, effort)];
/** Einheiten einer Sportart aus einem Training. Meist ist es genau eine. */
export const unitDetails = (workout: Workout, lang: Lang, effort = true): string[] | null => (isUnit(workout) ? entryDetails(workout.exercises[0], lang, effort) : null);

export const SAMPLES = ['climbing', 'boxing', 'swimming'] as const;
export type Sample = (typeof SAMPLES)[number];
/** Vorschläge zum Loslegen, alles darin lässt sich vor dem Speichern ändern. */
export function sampleFields(sample: Sample): Field[] {
  if (sample === 'climbing') return [{ id: 'counter', kind: 'counter', name: t('sampleRoutes') }, { id: 'grade', kind: 'grade' }];
  if (sample === 'boxing') return [{ id: 'rounds', kind: 'rounds' }, { id: 'focus', kind: 'focus', options: t('sampleFocus').split(', ') }];
  return [{ id: 'distance', kind: 'distance', unit: 'm' }];
}
