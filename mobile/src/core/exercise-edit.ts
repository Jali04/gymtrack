// Übungen anlegen, ändern und zwischen Konten übertragen. Typ und Kategorie wie saveExercise in js/exercises.js.
import { same } from './edits';
import { categoryDomain, categoryType, exerciseDomain, exerciseType, findExercise, fold, isArchived, isBodyweightName, isUnilateral, machineOf } from './exercises';
import { detectedMuscles, ownMuscles } from './muscles';
import type { MuscleShares } from './muscle-data';
import type { Exercise, ExerciseFlags, ExType, Library, Machine, Template, Workout, WorkoutEntry } from './types';
import { entryHasData, isEmpty, uid } from './workout';

export interface ExerciseForm {
  name: string;
  notes: string;
  type: ExType;
  domain: 'gym' | 'mobility';
  bodyweight: boolean;
  unilateral: boolean;
  /** null = nicht angegeben */
  machine: Machine | null;
  /** null = am Namen erkannt */
  muscles: MuscleShares | null;
}

export const newForm = (name = '', domain: ExerciseForm['domain'] = 'gym'): ExerciseForm => ({
  name, notes: '', type: domain === 'mobility' ? 'stretch' : 'strength', domain, bodyweight: isBodyweightName(name),
  unilateral: false, machine: null, muscles: null,
});

export const formOf = (lib: Library, ex: Exercise): ExerciseForm => ({
  name: ex.name,
  notes: ex.notes ?? '',
  type: exerciseType(lib, ex),
  domain: exerciseDomain(lib, ex),
  bodyweight: lib.profile.exerciseFlags[ex.id]?.bodyweight ?? isBodyweightName(ex.name),
  unilateral: isUnilateral(lib, ex.id),
  machine: machineOf(lib, ex.id),
  muscles: ownMuscles(lib, ex),
});

/**
 * Neuer Name im Formular. Klingt er anders als der alte nach Körpergewicht, stellt sich der Schalter
 * danach. Klingt er wieder wie beim Öffnen, gilt die Angabe von dort: Beim Tippen ändert sich das kurz.
 */
export function withName(form: ExerciseForm, name: string, before: ExerciseForm): ExerciseForm {
  const byName = isBodyweightName(name);
  // An einer Maschine ist es kein Körpergewicht, auch wenn der Name danach klingt.
  if ((form.machine && usesMachine(form)) || byName === isBodyweightName(form.name)) return { ...form, name };
  return { ...form, name, bodyweight: byName === isBodyweightName(before.name) ? before.bodyweight : byName };
}

/** Ohne Maschine gilt für das Körpergewicht wieder der Name, falls er sich inzwischen geändert hat. */
export function withMachine(form: ExerciseForm, machine: Machine | null, before: ExerciseForm): ExerciseForm {
  if (machine) return { ...form, machine };
  const byName = isBodyweightName(form.name);
  return { ...form, machine, bodyweight: byName === isBodyweightName(before.name) ? before.bodyweight : byName };
}

/** Bei diesen Typen steht der Bereich fest. */
export const fixedDomain = (type: ExType): ExerciseForm['domain'] | null =>
  type === 'stretch' ? 'mobility' : type === 'cardio' ? 'gym' : null;

/**
 * Neuer Typ im Formular. Der Bereich folgt aus der eigenen Wahl (`chosen`), sonst aus dem Stand beim
 * Öffnen, nie aus einem nur kurz angetippten Typ. Wird etwas zu Kraft, gehört es wie in der Web-App
 * erst einmal nicht zu Mobility, sonst fehlten Pause und Rekorde.
 */
export const withType = (form: ExerciseForm, type: ExType, before: ExerciseForm, chosen?: ExerciseForm['domain'] | null): ExerciseForm => ({
  ...form,
  type,
  domain: fixedDomain(type) ?? chosen ?? (type === 'strength' && before.type !== 'strength' ? 'gym' : before.domain),
});

/** Sätze zählen in der Web-App nur bei Kraft für die Muskeln. Bei Halten und Zeit sind sie eine Angabe. */
export const usesMuscles = (type: ExType) => type !== 'cardio' && type !== 'stretch';

/** Laufen oder Radfahren macht niemand je Seite. */
export const usesSides = (type: ExType) => type !== 'cardio';
export const usesMachine = (form: Pick<ExerciseForm, 'type' | 'bodyweight'>) => form.type === 'strength' && !form.bodyweight;

/** Ältere Versionen der Web-App leiten Typ und Bereich aus der Kategorie ab. */
export function legacyCategory(type: ExType, domain: ExerciseForm['domain']): string {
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
  const name = next.name.trim();
  const domain = fixedDomain(type) ?? next.domain;

  const { archived, ...flags }: ExerciseFlags = { ...(old && lib.profile.exerciseFlags[old.id]) };
  if (archived && old?.id === id) (flags as ExerciseFlags).archived = true;
  if (!old || next.bodyweight !== now.bodyweight || name !== now.name || type !== now.type) {
    // Die Web-App erkennt Körpergewicht nicht am Namen, sie kennt nur die Angabe. Ein Nein steht nur da, wo der Name Ja sagt.
    if (type === 'strength' && (next.bodyweight || isBodyweightName(name))) flags.bodyweight = next.bodyweight;
    else if (!next.bodyweight) delete flags.bodyweight;
  }
  if (!old || next.unilateral !== now.unilateral || type !== now.type) {
    if (next.unilateral && usesSides(type)) flags.unilateral = true;
    else delete flags.unilateral;
  }
  if (!old || next.machine !== now.machine || usesMachine(next) !== usesMachine(now)) {
    if (next.machine && usesMachine(next)) flags.machine = next.machine;
    else delete flags.machine;
  }
  if (!old || !same(next.muscles, now.muscles)) {
    if (next.muscles && Object.keys(next.muscles).length) flags.muscles = next.muscles;
    else delete flags.muscles;
  }
  let category = old?.category ?? '';
  const fits = categoryFits(lib, category, type, domain);
  if (!old || !fits || type !== now.type || domain !== now.domain) Object.assign(flags, { type, domain });
  if (!fits) {
    // Was bisher an der Kategorie hing und mit ihr verschwände, bleibt an der Übung stehen.
    const shown = detectedMuscles(lib, { name, category });
    category = legacyCategory(type, domain);
    if (!flags.muscles && !same(shown, detectedMuscles(lib, { name, category }))) flags.muscles = shown;
  }
  return { exercise: { ...old, id, name, category, notes: next.notes.trim() || null, domain }, flags };
}

/** Auch eine laufende Zeit oder ein schon getipptes Gewicht soll nicht verschwinden. */
export const isStarted = (e: WorkoutEntry) => entryHasData(e) || e.sets.some((s) => s.holdAt || !isEmpty(s.weight));

/** Hat Sätze im Verlauf oder im laufenden Training. */
export const isTrained = (lib: Library, current: Workout | null, id: string): boolean =>
  lib.workouts.some((w) => w.exercises.some((e) => e.exId === id)) ||
  !!current?.exercises.some((e) => e.exId === id && isStarted(e));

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
 * angelegt (`added`). Was dort an Notiz, Muskeln und Körpergewicht noch fehlt, wird
 * ergänzt (`filled`), Vorhandenes bleibt. `ids` übersetzt die Kennungen.
 */
export function adoptExercises(guest: Library, used: Set<string>, account: Library) {
  const ids = new Map<string, string>();
  const added: { exercise: Exercise; flags: ExerciseFlags }[] = [];
  // Zwei gleichnamige Übungen können dieselbe im Konto treffen: Die zweite ergänzt, was nach der ersten noch fehlt.
  const filled = new Map<string, (typeof added)[number]>();
  const taken = new Set(account.exercises.map((x) => x.id));
  // Auch eine im Konto gelöschte Übung steht noch in Trainings. Die sollen nicht plötzlich anders heißen.
  const logged = (ex: Exercise) =>
    account.workouts.some((w) => w.exercises.some((e) => e.exId === ex.id && !!e.exName && fold(e.exName) !== fold(ex.name)));
  for (const ex of guest.exercises.filter((x) => used.has(x.id))) {
    const type = exerciseType(guest, ex);
    const alike = account.exercises.filter((x) => fold(x.name) === fold(ex.name) && exerciseType(account, x) === type);
    const active = alike.filter((x) => !isArchived(account, x.id));
    const found = active.find((x) => x.id === ex.id) ?? active[0] ?? alike[0];
    const own = guest.profile.exerciseFlags[ex.id] ?? {};
    const id = found?.id ?? (taken.has(ex.id) || logged(ex) ? uid() : ex.id);
    ids.set(ex.id, id);
    if (!found) added.push({ exercise: { ...ex, id }, flags: { type, domain: exerciseDomain(guest, ex), ...own } });
    else {
      const { bodyweight, unilateral, machine, muscles } = own;
      const so = filled.get(found.id) ?? { exercise: found, flags: account.profile.exerciseFlags[found.id] ?? {} };
      filled.set(found.id, {
        exercise: { ...so.exercise, notes: so.exercise.notes || ex.notes },
        flags: { ...(bodyweight != null && { bodyweight }), ...(unilateral && { unilateral }), ...(machine && { machine }), ...(muscles && { muscles }), ...so.flags },
      });
    }
  }
  return { ids, added, filled: [...filled.values()] };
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
