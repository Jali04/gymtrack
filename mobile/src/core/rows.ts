// Übersetzung zwischen Supabase-Zeilen und App-Daten, gleich wie js/sync.js.

import type { Domain, Exercise, Profile, Program, Template, Workout, WorkoutEntry } from './types';

type Row = Record<string, any>;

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
});

export const toProgram = (r: Row): Program => ({
  id: String(r.id),
  name: String(r.name ?? ''),
  schedule: isMap(r.schedule) ? r.schedule : {},
});

export const toProfile = (r: Row | null): Profile => ({
  activeProgramId: idOrNull(r?.active_program_id),
  exerciseFlags: isMap(r?.exercise_flags) ? r.exercise_flags : {},
  customCategories: isMap(r?.custom_categories) ? r.custom_categories : {},
  weekStatus: isMap(r?.week_status) ? r.week_status : {},
  settings: isMap(r?.settings) ? r.settings : {},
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
