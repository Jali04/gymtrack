import { entryType, exerciseDomain, exerciseType, templateDomain, templateExercises, workoutDomain } from '../core/exercises';
import { isUnit } from '../core/sports';
import type { Domain, Exercise, ExType, Library, Template, Workout } from '../core/types';
import type { IconName } from '../ui/kit';
import { sportIcon } from './sports';

export const TYPE_ICON: Record<ExType, IconName> = {
  strength: 'dumbbell.fill',
  cardio: 'figure.run',
  stretch: 'figure.flexibility',
  isometric: 'figure.core.training',
  time: 'timer',
};

const icon = (types: ExType[], domain: Domain): IconName => {
  if (types.length && types.every((x) => x === 'cardio')) return TYPE_ICON.cardio;
  return { gym: TYPE_ICON.strength, mobility: TYPE_ICON.stretch, mixed: 'figure.strengthtraining.functional' as const }[domain];
};

/** Kraft im Bereich Mobility, etwa Katze-Kuh, ist keine Hantelübung. */
export const exerciseIcon = (lib: Library, ex: Exercise): IconName =>
  exerciseType(lib, ex) === 'strength' && exerciseDomain(lib, ex) === 'mobility' ? TYPE_ICON.stretch : TYPE_ICON[exerciseType(lib, ex)];

export const templateIcon = (lib: Library, template: Template) =>
  icon(templateExercises(lib, template).map((ex) => exerciseType(lib, ex)), templateDomain(lib, template));

export const workoutIcon = (lib: Library, workout: Workout) =>
  isUnit(workout) ? sportIcon(workout.exercises[0].sportIcon) : icon(workout.exercises.map((e) => entryType(lib, e)), workoutDomain(lib, workout));
