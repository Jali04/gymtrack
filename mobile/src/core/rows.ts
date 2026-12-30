// Übersetzung zwischen Supabase-Zeilen und App-Daten, gleich wie js/sync.js.

import type { Domain, Exercise, Food, FoodLog, MealPlan, Measurement, NutritionGoals, Profile, Program, Sport, Supplement, SupplementLog, Template, Workout, WorkoutEntry } from './types';

export type Row = Record<string, any>;

const isMap = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const idOrNull = (v: unknown) => (v == null || v === '' ? null : String(v));

export const toExercise = (r: Row): Exercise => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  category: String(r.category ?? ''),
  notes: r.notes ?? null,
  domain: r.domain ?? 'gym',
  updated_at: Number(r.updated_at) || 0,
});

export const fromExercise = (x: Exercise): Row => ({
  name: x.name,
  category: x.category,
  notes: x.notes || null,
  domain: x.domain ?? 'gym',
});

export const toTemplate = (r: Row): Template => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  type: String(r.type || 'training'),
  exerciseIds: Array.isArray(r.exercise_ids) ? r.exercise_ids.map(String) : [],
  domain: r.domain ?? 'gym',
  targets: isMap(r.targets) ? r.targets : null,
  updated_at: Number(r.updated_at) || 0,
});

export const fromTemplate = (x: Template): Row => ({
  name: x.name,
  type: x.type,
  exercise_ids: x.exerciseIds,
  domain: x.domain ?? 'gym',
  targets: x.targets && Object.keys(x.targets).length ? x.targets : null,
});

export const toProgram = (r: Row): Program => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  schedule: isMap(r.schedule) ? r.schedule : {},
  inOrder: r.in_order === true,
  updated_at: Number(r.updated_at) || 0,
});

export const fromProgram = (x: Program): Row => ({ name: x.name, schedule: x.schedule, in_order: !!x.inOrder });

/** Es gibt nur eins je Konto. */
export const PROFILE_ID = 'profile';

const pick = (v: unknown, keys: string[]): Record<string, any> =>
  isMap(v) ? Object.fromEntries(keys.filter((k) => k in v).map((k) => [k, v[k]])) : {};

/** Die Felder des Profils, die diese App ändern darf. */
export type ProfileFields = Pick<Profile, 'activeProgramId' | 'exerciseFlags' | 'weekStatus' | 'updated_at'> & { id: string; weeklyGoal?: number };

export const toProfileFields = (r: Row): ProfileFields => ({
  id: PROFILE_ID,
  activeProgramId: idOrNull(r.active_program_id),
  exerciseFlags: isMap(r.exercise_flags) ? r.exercise_flags : {},
  weekStatus: isMap(r.week_status) ? r.week_status : {},
  weeklyGoal: isMap(r.settings) && typeof r.settings.weeklyGoal === 'number' ? r.settings.weeklyGoal : undefined,
  updated_at: Number(r.updated_at) || 0,
});

/** `weekly_goal` ist keine Spalte: profileColumns trägt es in die Einstellungen ein. */
export const fromProfileFields = (x: ProfileFields): Row => ({
  active_program_id: x.activeProgramId, exercise_flags: x.exerciseFlags, week_status: x.weekStatus, weekly_goal: x.weeklyGoal,
});

/**
 * Die Einstellungen sind eine einzige Spalte. Ausgangspunkt ist immer die ganze Zeile aus dem
 * Konto, sonst wären alle Einstellungen weg, die diese App nicht kennt.
 */
export function profileColumns({ weekly_goal, ...changes }: Row, stored: Row | null): Row {
  return weekly_goal == null ? changes : { ...changes, settings: { ...(isMap(stored?.settings) ? stored.settings : {}), weeklyGoal: weekly_goal } };
}

/** Nur was diese App braucht. Der Rest des Profils kommt nicht aufs Gerät. */
export const toProfile = (r: Row | null): Profile => ({
  activeProgramId: idOrNull(r?.active_program_id),
  exerciseFlags: isMap(r?.exercise_flags) ? r.exercise_flags : {},
  updated_at: Number(r?.updated_at) || 0,
  customCategories: isMap(r?.custom_categories) ? r.custom_categories : {},
  weekStatus: isMap(r?.week_status) ? r.week_status : {},
  settings: pick(r?.settings, ['unit', 'restTimer', 'barWeight', 'plates', 'categoryMuscles', 'customMuscles', 'weeklyGoal']),
});

export const toMeasurement = (r: Row): Measurement => ({
  id: String(r.id),
  date: Number(r.date),
  weight: Number(r.weight),
  bf: Number(r.bf) || null,
  note: r.note || null,
  updated_at: Number(r.updated_at) || 0,
});

export const fromMeasurement = (x: Measurement): Row => ({ date: x.date, weight: x.weight, bf: x.bf || null, note: x.note || null });

/** Vieles steht in der jsonb-Spalte `weekdays`. Sehr alte Zeilen haben dort nur die Wochentage. */
const metaOf = (r: Row): Row => (Array.isArray(r.weekdays) ? { days: r.weekdays } : isMap(r.weekdays) ? r.weekdays : {});
const textOrNull = (v: unknown) => (v == null || v === '' ? null : String(v));

export const toSupplement = (r: Row): Supplement => {
  const meta = metaOf(r);
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    form: textOrNull(r.form),
    time: textOrNull(r.time),
    dose: { amount: textOrNull(r.dosage), unit: textOrNull(r.unit), stock: Number(r.supply) || null, takenThen: Number(meta.lastRefillTakenCount) || 0 },
    // Die Web-App füllt immer beides aus. Was zum Rhythmus nicht gehört, soll keine Änderung vortäuschen.
    plan: {
      frequency: textOrNull(r.frequency),
      days: r.frequency === 'weekdays' && Array.isArray(meta.days) ? meta.days : null,
      every: r.frequency === 'every_x_days' ? Number(meta.frequencyValue) || null : null,
    },
    state: { active: r.active !== false, pauses: Array.isArray(meta.pausePeriods) ? meta.pausePeriods : [] },
    color: textOrNull(meta.color),
    notes: textOrNull(meta.notes),
    scoop: textOrNull(meta.scoopSize),
    createdAt: Number(meta.createdAt) || Number(r.updated_at) || 0,
    updated_at: Number(r.updated_at) || 0,
  };
};

export const fromSupplement = ({ id: _id, updated_at: _at, ...fields }: Supplement): Row => fields;

/** Verteilt die Gruppen auf Spalten und jsonb. Was dort sonst noch steht, bleibt. */
export function supplementColumns(changes: Row, stored: Row | null): Row {
  const { dose, plan, state, color, notes, scoop, createdAt, ...columns } = changes;
  const old = stored ? metaOf(stored) : {};
  const meta = {
    ...(plan && { days: plan.days, frequencyValue: plan.every }),
    ...(dose && { lastRefillTakenCount: dose.takenThen }),
    ...(state && { pausePeriods: state.pauses }),
    ...(color !== undefined && { color }),
    ...(notes !== undefined && { notes }),
    ...(scoop !== undefined && { scoopSize: scoop }),
    // Ohne Anlagedatum gilt der Stempel der Zeile, und der ändert sich mit jedem Schreiben.
    ...(!old.createdAt && { createdAt: stored ? Number(stored.updated_at) : createdAt }),
  };
  return {
    ...columns,
    ...(dose && { dosage: dose.amount, unit: dose.unit, supply: dose.stock }),
    ...(plan && { frequency: plan.frequency }),
    ...(state && { active: state.active }),
    ...(Object.keys(meta).length && { weekdays: { ...old, ...meta } }),
  };
}

export const toSupplementLog = (r: Row): SupplementLog => ({
  id: String(r.id), suppId: String(r.supp_id), date: String(r.date), taken: r.taken !== false, updated_at: Number(r.updated_at) || 0,
});
export const fromSupplementLog = (x: SupplementLog): Row => ({ supp_id: x.suppId, date: x.date, taken: x.taken });

const nutrients = (r: Row) => ({ calories: Number(r.calories) || 0, protein: Number(r.protein) || 0, carbs: Number(r.carbs) || 0, fat: Number(r.fat) || 0 });

export const toFoodLog = (r: Row): FoodLog => ({
  id: String(r.id),
  date: String(r.date),
  meal: String(r.time_of_day ?? ''),
  entry: { name: String(r.name ?? ''), ...nutrients(r), grams: Number(r.grams) || 0, amount: Number(r.logged_amount) || null, unit: textOrNull(r.logged_unit) },
  updated_at: Number(r.updated_at) || 0,
});
export const fromFoodLog = (x: FoodLog): Row => ({ date: x.date, time_of_day: x.meal, entry: x.entry });
export function foodLogColumns({ entry, ...columns }: Row): Row {
  if (!entry) return columns;
  const { amount, unit, ...values } = entry;
  return { ...columns, ...values, logged_amount: amount, logged_unit: unit };
}

/** Die Zeile hat keine eigene Kennung, sie gehört zum Konto. */
export const GOALS_ID = 'goals';
export const toNutritionGoals = (r: Row): NutritionGoals => ({ id: GOALS_ID, goals: nutrients(r), updated_at: Number(r.updated_at) || 0 });
export const fromNutritionGoals = (x: NutritionGoals): Row => ({ goals: x.goals });
export const nutritionGoalsColumns = ({ goals }: Row): Row => ({ ...goals });

export const toFood = (r: Row): Food => ({
  id: String(r.id), name: String(r.name ?? ''), per: { ...nutrients(r), size: Number(r.serving_size) || 100 }, custom: r.is_custom !== false, updated_at: Number(r.updated_at) || 0,
});
export const fromFood = (x: Food): Row => ({ name: x.name, per: x.per, is_custom: x.custom });
export function foodColumns({ per, ...columns }: Row): Row {
  if (!per) return columns;
  const { size, ...values } = per;
  return { ...columns, ...values, serving_size: size };
}

export const toMealPlan = (r: Row): MealPlan => ({
  id: String(r.id), name: String(r.name || 'Mein Plan'), content: String(r.content ?? ''), active: r.active === true, order: Number(r.sort_order) || 0, updated_at: Number(r.updated_at) || 0,
});
export const fromMealPlan = (x: MealPlan): Row => ({ name: x.name, content: x.content, active: x.active, sort_order: x.order });

export const toSport = (r: Row): Sport => ({
  id: String(r.id), name: String(r.name ?? ''), icon: String(r.icon ?? 'other'), domain: r.domain === 'mobility' ? 'mobility' : 'gym',
  // Unbekannte Bausteine bleiben drin, damit sie beim Speichern nicht verloren gehen.
  fields: Array.isArray(r.fields) ? r.fields.filter(isMap) as Sport['fields'] : [], draft: r.draft === true, archived: r.archived === true, updated_at: Number(r.updated_at) || 0,
});
export const fromSport = ({ name, icon, domain, fields, draft, archived }: Sport): Row => ({ name, icon, domain, fields, draft, archived });

export const toWorkout = (r: Row): Workout => ({
  id: String(r.id),
  startTime: Number(r.start_time) || Number(r.date),
  endTime: r.end_time ? Number(r.end_time) : null,
  date: Number(r.date) || Number(r.start_time),
  exercises: (Array.isArray(r.exercises) ? r.exercises : [])
    .filter(isMap)
    .map((e) => ({ ...e, sets: Array.isArray(e.sets) ? e.sets.filter(isMap) : [] }) as WorkoutEntry),
  templateId: idOrNull(r.template_id),
  templateName: r.template_name || null,
  notes: r.notes ?? null,
  domain: (r.domain as Domain) || 'gym',
  updated_at: Number(r.updated_at) || 0,
});

export const fromWorkout = (w: Workout, userId: string): Row => ({
  id: w.id,
  user_id: userId,
  ...fromWorkoutFields(w),
  updated_at: w.updated_at ?? w.endTime ?? w.date,
});

export const fromWorkoutFields = (w: Workout): Row => ({
  // Die Spalten sind bigint: Mit Nachkommastellen käme das Training nie an.
  start_time: Math.round(w.startTime),
  end_time: w.endTime == null ? null : Math.round(w.endTime),
  date: Math.round(w.date),
  exercises: w.exercises,
  template_id: w.templateId ?? null,
  template_name: w.templateName ?? null,
  notes: w.notes ?? null,
  domain: w.domain ?? 'gym',
});
