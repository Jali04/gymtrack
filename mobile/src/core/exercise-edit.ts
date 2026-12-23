// Übungen anlegen, ändern und zwischen Konten übertragen. Typ und Kategorie wie saveExercise in js/exercises.js.
import { same } from './edits';
import { categoryDomain, categoryType, exerciseDomain, exerciseType, findExercise, fold } from './exercises';
import { detectedMuscles, ownMuscles } from './muscles';
import type { MuscleShares } from './muscle-data';
import type { Exercise, ExerciseFlags, ExType, Library, Template, Workout } from './types';
import { entryHasData, uid } from './workout';

export interface ExerciseForm {
  name: string;
  notes: string;
  type: ExType;
  domain: 'gym' | 'mobility';
  bodyweight: boolean;
  /** null = am Namen erkannt */
  muscles: MuscleShares | null;
}

export const newForm = (name = '', domain: ExerciseForm['domain'] = 'gym'): ExerciseForm => ({
  name, notes: '', type: domain === 'mobility' ? 'stretch' : 'strength', domain, bodyweight: false, muscles: null,
});

export const formOf = (lib: Library, ex: Exercise): ExerciseForm => ({
  name: ex.name,
  notes: ex.notes ?? '',
  type: exerciseType(lib, ex),
  domain: exerciseDomain(lib, ex),
  bodyweight: !!lib.profile.exerciseFlags[ex.id]?.bodyweight,
  muscles: ownMuscles(lib, ex),
});

/** Bei diesen Typen steht der Bereich fest. */
export const fixedDomain = (type: ExType): ExerciseForm['domain'] | null =>
  type === 'stretch' ? 'mobility' : type === 'cardio' ? 'gym' : null;

/** Muskeln zählen in der Web-App nur bei Kraftübungen. */
export const usesMuscles = (type: ExType) => type !== 'cardio' && type !== 'stretch';

/** Ältere Versionen der Web-App leiten Typ und Bereich aus der Kategorie ab. */
function legacyCategory(type: ExType, domain: ExerciseForm['domain']): string {
  if (type === 'cardio') return 'Cardio';
  if (type === 'stretch') return 'Dehnen';
  return domain === 'mobility' ? 'Mobility' : '';
}
function categoryFits(lib: Library, category: string, type: ExType, domain: ExerciseForm['domain']): boolean {
  const old = categoryType(lib, category);
  // Halten und Zeit kennen sie nur als Kraft.
  return (old === type || (old === 'strength' && (type === 'isometric' || type === 'time'))) && categoryDomain(lib, category) === domain;
}

/**
 * Der neue Stand einer Übung. Von einer vorhandenen (`old`) ändert sich nur, was
 * im Formular seit `before` geändert wurde: Ein Abgleich kann sie inzwischen erneuert haben.
 */
export function editedExercise(
  lib: Library, old: Exercise | undefined, id: string, before: ExerciseForm, form: ExerciseForm,
): { exercise: Exercise; flags: ExerciseFlags } {
  const now = old ? formOf(lib, old) : form;
  const next = { ...now };
  const take = <K extends keyof ExerciseForm>(key: K) => {
    if (!old || !same(form[key], before[key])) next[key] = form[key];
  };
  (Object.keys(form) as (keyof ExerciseForm)[]).forEach(take);
  const { type } = next;
  const domain = fixedDomain(type) ?? next.domain;

  const { archived, ...flags }: ExerciseFlags = { ...(old && lib.profile.exerciseFlags[old.id]) };
  if (archived && old?.id === id) (flags as ExerciseFlags).archived = true;
  let category = old?.category ?? '';
  if (!old || type !== now.type || domain !== now.domain) Object.assign(flags, { type, domain });
  if (!categoryFits(lib, category, type, domain)) {
    // Muskeln, die bisher nur an der Kategorie hingen, sonst mit ihr verloren gingen.
    const shares = old && !flags.muscles ? detectedMuscles(lib, old) : {};
    if (Object.keys(shares).length) flags.muscles = shares;
    category = legacyCategory(type, domain);
  }
  if (!old || !same(next.bodyweight, now.bodyweight)) {
    if (next.bodyweight) flags.bodyweight = true;
    else delete flags.bodyweight;
  }
  if (!old || !same(next.muscles, now.muscles)) {
    if (next.muscles && Object.keys(next.muscles).length) flags.muscles = next.muscles;
    else delete flags.muscles;
  }
  return { exercise: { ...old, id, name: next.name.trim(), category, notes: next.notes.trim() || null, domain }, flags };
}

/** Hat Sätze im Verlauf oder im laufenden Training. */
export const isTrained = (lib: Library, current: Workout | null, id: string): boolean =>
  lib.workouts.some((w) => w.exercises.some((e) => e.exId === id)) ||
  !!current?.exercises.some((e) => e.exId === id && entryHasData(e));

/** Tauscht eine Übung in einer Vorlage aus, `to` null entfernt sie. Zielwerte gelten für den alten Typ und fallen weg. */
export function swapExercise(template: Template, from: string, to: string | null): Template {
  const { [from]: _old, ...targets } = template.targets ?? {};
  return {
    ...template,
    exerciseIds: template.exerciseIds.flatMap((id) => (id !== from ? [id] : to ? [to] : [])),
    targets: Object.keys(targets).length ? targets : null,
  };
}

/* ---- Ohne Konto Entstandenes ins Konto übernehmen ---- */

/**
 * Sucht die Übungen ohne Konto im Konto, nach Name und Typ. Was fehlt, wird dort
 * angelegt. `ids` übersetzt die Kennungen.
 */
export function adoptExercises(guest: Library, used: Set<string>, account: Library) {
  const ids = new Map<string, string>();
  const added: { exercise: Exercise; flags: ExerciseFlags }[] = [];
  const taken = new Set(account.exercises.map((x) => x.id));
  for (const ex of guest.exercises.filter((x) => used.has(x.id))) {
    const type = exerciseType(guest, ex);
    const alike = account.exercises.filter((x) => fold(x.name) === fold(ex.name) && exerciseType(account, x) === type);
    const found = alike.find((x) => x.id === ex.id) ?? alike[0];
    const id = found?.id ?? (taken.has(ex.id) ? uid() : ex.id);
    ids.set(ex.id, id);
    if (!found) added.push({ exercise: { ...ex, id }, flags: { type, domain: exerciseDomain(guest, ex), ...guest.profile.exerciseFlags[ex.id] } });
  }
  return { ids, added };
}

export function adoptTemplate(template: Template, ids: Map<string, string>): Template {
  const targets = Object.entries(template.targets ?? {}).flatMap(([id, target]) => (ids.has(id) ? [[ids.get(id)!, target]] : []));
  return { ...template, exerciseIds: template.exerciseIds.flatMap((id) => ids.get(id) ?? []), targets: Object.fromEntries(targets) };
}

export function adoptWorkout(workout: Workout, guest: Library, ids: Map<string, string>): Workout {
  return {
    ...workout,
    exercises: workout.exercises.map((e) => {
      if (e.isCustom || !e.exId) return e;
      const id = ids.get(e.exId);
      if (id) return { ...e, exId: id };
      // Ohne Konto schon gelöscht: Dieselbe Kennung kann im Konto eine andere Übung sein.
      const { exId: _exId, ...rest } = e;
      const exType = e.exType ?? 'strength';
      return { ...rest, isCustom: true, customName: e.exName ?? findExercise(guest, e.exId)?.name ?? '?', exType, customCategory: legacyCategory(exType, 'gym') };
    }),
  };
}
