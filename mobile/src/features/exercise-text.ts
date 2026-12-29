import { exerciseDomain, exerciseType, isUnilateral, machineOf } from '../core/exercises';
import { usesMuscles } from '../core/exercise-edit';
import { MUSCLE_GROUPS, type MuscleShares } from '../core/muscle-data';
import { detectedMuscles, groupShares, ownMuscles } from '../core/muscles';
import type { Exercise, ExType, Library, Machine } from '../core/types';
import { getLang, t, type TextKey } from '../lib/i18n';

export const TYPE_TEXT: Record<ExType, { name: TextKey; hint: TextKey }> = {
  strength: { name: 'typeStrength', hint: 'typeStrengthHint' },
  cardio: { name: 'typeCardio', hint: 'typeCardioHint' },
  stretch: { name: 'typeStretch', hint: 'typeStretchHint' },
  isometric: { name: 'typeIsometric', hint: 'typeIsometricHint' },
  time: { name: 'typeTime', hint: 'typeTimeHint' },
};

export const MACHINE_TEXT: Record<Machine, { name: TextKey; full: TextKey; hint: TextKey }> = {
  stack: { name: 'machineStack', full: 'machineStackFull', hint: 'machineStackHint' },
  plates: { name: 'machinePlates', full: 'machinePlatesFull', hint: 'machinePlatesHint' },
};

export const muscleName = (group: { de: string; en: string }) => group[getLang()];

/** „Brust, Trizeps (½)“, Hauptmuskeln zuerst. Mit `singles` auch die Einzelmuskeln: „Brust: Obere Brust“ */
export function musclesText(shares: MuscleShares, singles: (group: string) => string[] = () => []): string {
  const name = (g: (typeof MUSCLE_GROUPS)[number]) => [muscleName(g), singles(g.id).join(' + ')].filter(Boolean).join(': ');
  const main = MUSCLE_GROUPS.filter((g) => shares[g.id] >= 1).map(name);
  const minor = MUSCLE_GROUPS.filter((g) => shares[g.id] < 1).map((g) => `${name(g)} (½)`);
  return [...main, ...minor].join(', ');
}

/** Zeile unter dem Namen: Typ, wenn es nicht die übliche Kraftübung ist, Hauptmuskeln und was sonst angegeben ist */
export function exerciseText(library: Library, ex: Exercise): string {
  const type = exerciseType(library, ex);
  const shares = usesMuscles(type) ? groupShares(library, ownMuscles(library, ex) ?? detectedMuscles(library, ex)) : {};
  const main = musclesText(Object.fromEntries(Object.entries(shares).filter(([, w]) => w >= 1)));
  const mobility = type === 'strength' && exerciseDomain(library, ex) === 'mobility';
  return [mobility ? t('areaMobility') : type === 'strength' && main ? '' : t(TYPE_TEXT[type].name), main, isUnilateral(library, ex.id) && t('unilateral')].filter(Boolean).join(' · ');
}
