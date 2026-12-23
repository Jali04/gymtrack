// Übersetzung zwischen Supabase-Zeilen und App-Daten, gleich wie js/sync.js.

import type { Domain, Exercise, Profile, Program, Template, Workout, WorkoutEntry } from './types';

export type Row = Record<string, any>;

const isMap = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
const idOrNull = (v: unknown) => (v == null || v === '' ? null : String(v));

export const toExercise = (r: Row): Exercise => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  category: String(r.category ?? ''),
  notes: r.notes ?? null,
  domain: r.domain ?? 'gym',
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
  updated_at: Number(r.updated_at) || 0,
});

export const fromProgram = (x: Program): Row => ({ name: x.name, schedule: x.schedule });

const pick = (v: unknown, keys: string[]): Record<string, any> =>
  isMap(v) ? Object.fromEntries(keys.filter((k) => k in v).map((k) => [k, v[k]])) : {};

/** Nur was diese App braucht. Der Rest des Profils kommt nicht aufs Gerät. */
export const toProfile = (r: Row | null): Profile => ({
  activeProgramId: idOrNull(r?.active_program_id),
  exerciseFlags: isMap(r?.exercise_flags) ? r.exercise_flags : {},
  customCategories: isMap(r?.custom_categories) ? r.custom_categories : {},
  weekStatus: {
    ...pick(r?.week_status, ['mode']),
    ...(Array.isArray(r?.week_status?.absences)
      ? { absences: r.week_status.absences.filter(isMap).map((a: Row) => pick(a, ['mode', 'from', 'to'])) }
      : {}),
    comeback: pick(r?.week_status?.comeback, ['status', 'startedAt', 'sessions', 'expiresAt']),
  },
  settings: pick(r?.settings, ['unit', 'restTimer', 'barWeight', 'plates']),
});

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
  start_time: w.startTime,
  end_time: w.endTime ?? null,
  date: w.date,
  exercises: w.exercises,
  template_id: w.templateId ?? null,
  template_name: w.templateName ?? null,
  notes: w.notes ?? null,
  domain: w.domain ?? 'gym',
  updated_at: w.updated_at ?? w.endTime ?? w.date,
});
