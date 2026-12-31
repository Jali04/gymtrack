// Herleitung von Typ und Abteilung, gleich wie js/db.js in der Web-App.

import type { Lang } from './format';
import { START_FOODS } from './start-foods';
import { EX_TYPES, MACHINES } from './types';
import type { Domain, ExType, Exercise, Library, Machine, Template, Workout, WorkoutEntry } from './types';

const LEGACY_CATEGORY_TYPE: Record<string, ExType> = { Cardio: 'cardio', Dehnen: 'stretch' };
const LEGACY_MOBILITY_CATEGORIES = ['Dehnen', 'Mobility', 'Stretching'];

/** Übungen, mit denen auch die Web-App ohne Konto startet (gleiche IDs). */
export const DEFAULT_EXERCISES: Exercise[] = [
  { id: 'e1', name: 'Bankdrücken', category: 'Brust' },
  { id: 'e2', name: 'Kniebeugen', category: 'Beine' },
  { id: 'e3', name: 'Kreuzheben', category: 'Rücken' },
  { id: 'e4', name: 'Schulterdrücken', category: 'Schultern' },
  { id: 'e5', name: 'Klimmzüge', category: 'Rücken' },
  { id: 'e6', name: 'Bizeps Curls', category: 'Arme' },
  { id: 'e7', name: 'Trizeps Dips', category: 'Arme' },
  { id: 'e8', name: 'Beinpresse', category: 'Beine' },
  { id: 'e9', name: 'Laufen', category: 'Cardio' },
  { id: 'e10', name: 'Hüftbeuger', category: 'Dehnen' },
];

/** Nur zum Anzeigen und Suchen. Gespeichert bleibt der deutsche Name, danach erkennen beide Apps die Übung. */
export const START_NAMES_EN: Record<string, string> = {
  'Bankdrücken': 'Bench press', 'Kniebeugen': 'Squats', 'Kreuzheben': 'Deadlift', 'Schulterdrücken': 'Shoulder press', 'Klimmzüge': 'Pull-ups',
  'Bizeps Curls': 'Bicep curls', 'Trizeps Dips': 'Tricep dips', 'Beinpresse': 'Leg press', 'Laufen': 'Running', 'Hüftbeuger': 'Hip flexor',
};

/** Dieselben, mit dem Bereich, den auch die Web-App dazu speichert. */
export const START_EXERCISES: Exercise[] = DEFAULT_EXERCISES.map((x) => ({
  ...x, notes: null, domain: LEGACY_MOBILITY_CATEGORIES.includes(x.category) ? 'mobility' : 'gym',
}));

export function emptyLibrary(): Library {
  return {
    exercises: START_EXERCISES,
    templates: [],
    programs: [],
    profile: { activeProgramId: null, exerciseFlags: {}, customCategories: {}, weekStatus: {}, settings: {} },
    workouts: [],
    measurements: [],
    supplements: [],
    supplement_log: [],
    nutrition_logs: [],
    nutrition_goals: [],
    food_library: START_FOODS,
    meal_plans: [],
    sports: [],
  };
}

function isExType(v: unknown): v is ExType {
  return EX_TYPES.includes(v as ExType);
}

export function categoryType(lib: Library, category: string | undefined): ExType {
  const own = category ? lib.profile.customCategories[category] : undefined;
  if (isExType(own)) return own;
  // hasOwn: Eine Kategorie kann auch „constructor“ heißen.
  return category && Object.hasOwn(LEGACY_CATEGORY_TYPE, category) ? LEGACY_CATEGORY_TYPE[category] : 'strength';
}

export function findExercise(lib: Library, id: string | undefined): Exercise | undefined {
  return id == null ? undefined : lib.exercises.find((e) => e.id === id);
}

export function exerciseType(lib: Library, ex: Exercise | undefined): ExType {
  if (!ex) return 'strength';
  const flag = lib.profile.exerciseFlags[ex.id]?.type;
  return isExType(flag) ? flag : categoryType(lib, ex.category);
}

export function entryType(lib: Library, entry: WorkoutEntry): ExType {
  if (isExType(entry.exType)) return entry.exType;
  if (entry.isCustom) return categoryType(lib, entry.customCategory);
  return exerciseType(lib, findExercise(lib, entry.exId));
}

export function entryName(lib: Library, entry: WorkoutEntry): string {
  if (entry.isCustom) return entry.customName || '?';
  return findExercise(lib, entry.exId)?.name ?? entry.exName ?? '?';
}

const plainName = (name: string) => name.toLowerCase().normalize('NFC').replace(/-/g, ' ');
const nameOf = (lib: Library, entry: WorkoutEntry) => plainName(entryName(lib, entry));

/** Hier bedeutet mehr Gewicht mehr Hilfe, also leichter. Rudern mit Brustunterstützung ist normales Rudern. */
const ASSISTED = /assist|(?<!(brust|rücken|bauch) ?)unterstütz|gravitron/;
export const isAssisted = (lib: Library, entry: WorkoutEntry) => ASSISTED.test(nameOf(lib, entry));

export const isBodyweightName = (name: string): boolean =>
  /klimmz|pull ?ups?\b|chin ?ups?\b|dips?\b|liegestütz|push ?ups?\b/.test(plainName(name)) && !ASSISTED.test(plainName(name));

/** Eingetragen wird nur Zusatzgewicht: laut Einstellung der Übung oder am Namen erkannt. */
export const isBodyweight = (lib: Library, entry: WorkoutEntry): boolean =>
  (entry.exId ? lib.profile.exerciseFlags[entry.exId]?.bodyweight : undefined) ?? isBodyweightName(entryName(lib, entry));

/** Nur, was ausdrücklich angegeben ist, am Namen wird hier nichts erkannt. */
export const machineOf = (lib: Library, id: string | undefined): Machine | null => {
  const machine = id == null ? undefined : lib.profile.exerciseFlags[id]?.machine;
  return MACHINES.find((x) => x === machine) ?? null;
};
export const isUnilateral = (lib: Library, id: string | undefined): boolean =>
  // Die Web-App lässt die Angabe stehen, wenn eine Übung zu Cardio wird.
  id != null && lib.profile.exerciseFlags[id]?.unilateral === true && exerciseType(lib, findExercise(lib, id)) !== 'cardio';

/** Mit freier Stange: Leichter als die Stange geht nicht. */
export const usesBarbell = (lib: Library, entry: WorkoutEntry): boolean => {
  if (machineOf(lib, entry.exId)) return false;
  const name = nameOf(lib, entry);
  // Einbeiniges Kreuzheben geht meist mit Kurzhantel, da zählt nur, was im Namen steht.
  const barbell = isUnilateral(lib, entry.exId) ? /langhantel|barbell/ : /bankdrück|bench press|kniebeuge|squat|kreuzheben|deadlift|langhantel|barbell/;
  return barbell.test(name) &&
    !/kurzhantel|dumbbell|\bkh\b|\bdb\b|kettlebell|maschine|machine|multipresse|smith|goblet|hack|bulgar|split|kabel|cable/.test(name);
};

/** Scheibenrechner nur dort, wo Scheiben gesteckt werden können. Die Angabe an der Übung geht vor dem Namen. */
export const usesPlates = (lib: Library, entry: WorkoutEntry): boolean => {
  if (isBodyweight(lib, entry) || isAssisted(lib, entry)) return false;
  const machine = machineOf(lib, entry.exId);
  // Einseitig an der Maschine: Je nach Bauart steckt alles auf einem Arm oder verteilt, das weiß die App nicht.
  if (machine) return machine === 'plates' && !isUnilateral(lib, entry.exId);
  return !/kurzhantel|dumbbell|\bkh\b|\bdb\b|kettlebell|kabel|cable/.test(nameOf(lib, entry));
};

export const categoryDomain = (lib: Library, category: string): 'gym' | 'mobility' =>
  categoryType(lib, category) === 'stretch' || LEGACY_MOBILITY_CATEGORIES.includes(category) ? 'mobility' : 'gym';

export function exerciseDomain(lib: Library, ex: Exercise): 'gym' | 'mobility' {
  if (exerciseType(lib, ex) === 'stretch') return 'mobility';
  const flag = lib.profile.exerciseFlags[ex.id]?.domain;
  if (flag === 'gym' || flag === 'mobility') return flag;
  return LEGACY_MOBILITY_CATEGORIES.includes(ex.category) ? 'mobility' : 'gym';
}

/** Zählt auch freie Übungen, die Web-App lässt sie weg. Unbekannt, wenn es die Übung nicht mehr gibt. */
function knownDomain(lib: Library, entry: WorkoutEntry): 'gym' | 'mobility' | undefined {
  if (entryType(lib, entry) === 'stretch') return 'mobility';
  if (entry.isCustom) return LEGACY_MOBILITY_CATEGORIES.includes(entry.customCategory ?? '') ? 'mobility' : 'gym';
  const ex = findExercise(lib, entry.exId);
  return ex && exerciseDomain(lib, ex);
}

function combine(domains: ('gym' | 'mobility')[]): Domain {
  const mobility = domains.includes('mobility');
  if (mobility && domains.includes('gym')) return 'mixed';
  return mobility ? 'mobility' : 'gym';
}

/** Für gelöschte Übungen zählt mit, was beim Beenden gespeichert wurde. */
export function workoutDomain(lib: Library, workout: Workout): Domain {
  const domains = workout.exercises.map((e) => knownDomain(lib, e));
  const known = domains.filter((d) => d !== undefined);
  if (known.length === domains.length || !workout.domain) return combine(known);
  return workout.domain === 'mixed' ? 'mixed' : combine([...known, workout.domain]);
}

export const entryDomain = (lib: Library, entry: WorkoutEntry, workout: Workout): 'gym' | 'mobility' =>
  knownDomain(lib, entry) ??
  ((workout.domain ?? workoutDomain(lib, workout)) === 'mobility' ? 'mobility' : 'gym');

/** Übungen der Vorlage. Gelöschte fallen weg, sie hätten nicht einmal einen Namen. */
export const templateExercises = (lib: Library, template: Template): Exercise[] =>
  template.exerciseIds.map((id) => findExercise(lib, id)).filter((ex) => ex !== undefined);

export function templateDomain(lib: Library, template: Template): Domain {
  const known = templateExercises(lib, template);
  return known.length ? combine(known.map((ex) => exerciseDomain(lib, ex))) : (template.domain ?? 'gym');
}

/** Filter über Vorlagen, Übungen und Verlauf. Gemischtes erscheint in beiden. */
export type Area = 'all' | 'gym' | 'mobility';
export const inArea = (domain: Domain, area: Area) => area === 'all' || domain === area || domain === 'mixed';

export const isArchived = (lib: Library, id: string) => !!lib.profile.exerciseFlags[id]?.archived;

/** Gespeicherter und englischer Name, beide sollen sich finden lassen. */
export const namesOf = (name: string): string[] => (Object.hasOwn(START_NAMES_EN, name) ? [name, START_NAMES_EN[name]] : [name]);

/** Angezeigter Name: Die Startübungen heißen auf Englisch anders, gespeichert bleibt der deutsche. */
export const nameIn = (name: string, lang: Lang) => (lang === 'en' ? namesOf(name).at(-1)! : name);

/** Häufig benutzte stehen oben, sonst nach dem angezeigten Namen. Archivierte kommen nur mit `archived`, dann ausschließlich. */
export function findExercises(lib: Library, query: string, area: Area = 'all', archived = false, lang: Lang = 'de'): Exercise[] {
  const usage = new Map<string, number>();
  for (const w of lib.workouts) {
    for (const e of w.exercises) if (e.exId) usage.set(e.exId, (usage.get(e.exId) ?? 0) + 1);
  }
  const q = fold(query);
  return lib.exercises
    .filter((e) => isArchived(lib, e.id) === archived && namesOf(e.name).some((name) => fold(name).includes(q)) && inArea(exerciseDomain(lib, e), area))
    .sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0) || nameIn(a.name, lang).localeCompare(nameIn(b.name, lang)));
}

/** Für Vergleiche: ohne Groß- und Kleinschreibung und Akzente. */
export const RUN_NAMES = ['laufen', 'joggen', 'running', 'lauf', 'run', 'jogging'];
/** Diese Übung lässt sich im Training mit GPS aufzeichnen. */
export const isRunName = (name: string) => RUN_NAMES.includes(fold(name.trim()));
export const isRunExercise = (lib: Library, ex: Exercise) => isRunName(ex.name) && exerciseType(lib, ex) === 'cardio';
export function fold(s: string): string {
  return s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
