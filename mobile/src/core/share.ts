// Vorlagen und Programme als Text weitergeben. Gleiches Format wie in der Web-App
// (openTemplateShare in js/modals.js, openProgramShare in js/programs.js).
import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';

import { same } from './edits';
import { editedExercise, fixedDomain, legacyCategory, newForm } from './exercise-edit';
import { categoryDomain, categoryType, emptyLibrary, exerciseDomain, exerciseType, findExercise, fold, isArchived, isUnilateral, machineOf, templateExercises } from './exercises';
import { detectedMuscles, ownMuscles, readSelection } from './muscles';
import { daysOf, programOf, unitsOf } from './program';
import { targetOf } from './targets';
import { EX_TYPES, MACHINES, type Exercise, type ExerciseFlags, type ExType, type Library, type Machine, type Program, type Template } from './types';
import type { MuscleShares } from './muscle-data';

const MAX = { code: 200_000, bytes: 2_000_000, name: 80, templates: 7, exercises: 200 };

interface SharedExercise { id: string; name: string; type: ExType; domain: 'gym' | 'mobility'; muscles: MuscleShares | null; unilateral: boolean; machine: Machine | null }
export interface Shared {
  /** null, wenn nur eine Vorlage geteilt wurde */
  program: Program | null;
  templates: Template[];
  exercises: SharedExercise[];
}

/* ---- Teilen ---- */

const pack = (payload: object) => {
  let binary = '';
  for (const byte of gzipSync(strToU8(JSON.stringify(payload)))) binary += String.fromCharCode(byte);
  return `gz:${btoa(binary)}`;
};

/** Notizen und selbst benannte Kategorien gehen nicht mit: Darin kann alles Mögliche stehen, auch zur Gesundheit. */
function sharedExercises(lib: Library, templates: Template[]) {
  const used = new Map(templates.flatMap((x) => templateExercises(lib, x)).map((x) => [x.id, x]));
  return [...used.values()].map((x) => {
    const muscles = ownMuscles(lib, x);
    const [type, domain] = [exerciseType(lib, x), exerciseDomain(lib, x)];
    const machine = machineOf(lib, x.id);
    return {
      id: x.id, name: x.name, category: legacyCategory(type, domain), type, domain,
      ...(muscles && { muscles }), ...(isUnilateral(lib, x.id) && { unilateral: true }), ...(machine && { machine }),
    };
  });
}
const sharedTemplate = (lib: Library, x: Template) => {
  const exerciseIds = templateExercises(lib, x).map((e) => e.id);
  const targets = Object.fromEntries(exerciseIds.flatMap((id) => { const goal = targetOf(x, id); return goal ? [[id, goal]] : []; }));
  return { id: x.id, name: x.name, type: 'training', exerciseIds, ...(Object.keys(targets).length && { targets }) };
};

export const templateCode = (lib: Library, template: Template) =>
  pack({ v: 't', t: sharedTemplate(lib, template), e: sharedExercises(lib, [template]) });

export function programCode(lib: Library, program: Program): string {
  const used = new Set(unitsOf(daysOf(program)));
  const templates = lib.templates.filter((x) => used.has(x.id) && x.type === 'training');
  return pack({
    v: 'p',
    p: { id: program.id, name: program.name, schedule: Object.fromEntries(Object.entries(program.schedule).map(([day, id]) => [day, String(id)]).filter(([, id]) => templates.some((x) => x.id === id))), inOrder: !!program.inOrder },
    t: templates.map((x) => sharedTemplate(lib, x)),
    e: sharedExercises(lib, templates),
  });
}

/* ---- Einfügen: Der Text kann von überall kommen. ---- */

type Raw = Record<string, unknown>;
const isMap = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);
const maps = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isMap) : []);
const idOf = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 100) : '');
/** Ohne Steuerzeichen und halbe Emojis: Die nimmt die Datenbank nicht an. Unsichtbares fällt auch weg. */
const nameOf = (v: unknown) => (typeof v !== 'string' ? ''
  : Array.from(v.slice(0, 1000).replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}\u200B\u2060\uFEFF]/gu, '').trim()).slice(0, MAX.name).join('').trim());
const once = <T extends { id: string }>(list: T[]) => [...new Map([...list].reverse().map((x) => [x.id, x])).values()].reverse();

function unpack(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.length > MAX.code) return null;
  // Rund um den Code darf noch etwas anderes stehen, zum Beispiel ein Gruß.
  const zipped = /gz:([A-Za-z0-9+/]+=*)/.exec(trimmed)?.[1];
  const bytes = Uint8Array.from(atob(zipped ?? trimmed), (ch) => ch.charCodeAt(0));
  if (!zipped) return JSON.parse(strFromU8(bytes));
  // Am Ende steht, wie groß es ausgepackt ist. Mehr packt fflate nicht aus.
  if (new DataView(bytes.buffer, bytes.length - 4, 4).getUint32(0, true) > MAX.bytes) return null;
  return JSON.parse(strFromU8(gunzipSync(bytes)));
}

const blank = emptyLibrary();

function readExercise(raw: Raw): SharedExercise[] {
  const [id, name] = [idOf(raw.id), nameOf(raw.name)];
  if (!id || !name) return [];
  const category = nameOf(raw.category);
  const type = EX_TYPES.find((x) => x === raw.type) ?? categoryType(blank, category);
  const domain = fixedDomain(type) ?? (raw.domain === 'gym' || raw.domain === 'mobility' ? raw.domain : categoryDomain(blank, category));
  const muscles = Object.fromEntries(Object.entries(readSelection(blank, raw.muscles, detectedMuscles(blank, { name, category })))
    .map(([group, share]) => [group, Math.min(share, 1)]));
  return [{
    id, name, type, domain, muscles: Object.keys(muscles).length ? muscles : null,
    unilateral: raw.unilateral === true, machine: MACHINES.find((x) => x === raw.machine) ?? null,
  }];
}

function readTemplate(raw: Raw, known: Set<string>): Template[] {
  // Ruhetage aus der Web-App. Hier ist ein Tag ohne Vorlage frei.
  if (raw.type === 'rest' || raw.type === 'couch') return [];
  const exerciseIds = [...new Set((Array.isArray(raw.exerciseIds) ? raw.exerciseIds : []).map(idOf))].filter((id) => known.has(id));
  const template = { id: idOf(raw.id), name: nameOf(raw.name), type: 'training', exerciseIds };
  if (!template.id || !template.name || !exerciseIds.length) return [];
  const goals = { ...template, targets: isMap(raw.targets) ? raw.targets as Template['targets'] : null };
  const targets = Object.fromEntries(exerciseIds.flatMap((id) => { const goal = targetOf(goals, id); return goal ? [[id, goal]] : []; }));
  return [{ ...template, targets: Object.keys(targets).length ? targets : null }];
}

/** null, wenn darin keine Vorlage und kein Programm steckt */
export function readShared(text: string): Shared | null {
  let raw: unknown;
  try {
    raw = unpack(text);
  } catch {
    return null;
  }
  if (!isMap(raw)) return null;
  const all = once(maps(raw.e).slice(0, MAX.exercises).flatMap(readExercise));
  const known = new Set(all.map((x) => x.id));
  const templates = once((raw.v === 't' && isMap(raw.t) ? [raw.t] : raw.v === 'p' ? maps(raw.t).slice(0, MAX.templates) : []).flatMap((x) => readTemplate(x, known)));
  if (!templates.length) return null;
  const used = new Set(templates.flatMap((x) => x.exerciseIds));
  const exercises = all.filter((x) => used.has(x.id));
  if (raw.v === 't') return { program: null, templates, exercises };
  if (!isMap(raw.p) || !nameOf(raw.p.name)) return null;
  const schedule = Object.fromEntries(Object.entries(isMap(raw.p.schedule) ? raw.p.schedule : {})
    .map(([day, id]) => [day, idOf(id)]).filter(([, id]) => templates.some((x) => x.id === id)));
  const program: Program = { id: idOf(raw.p.id), name: nameOf(raw.p.name), inOrder: raw.p.inOrder === true, schedule };
  return unitsOf(daysOf(program)).length ? { program, templates, exercises } : null;
}

export interface SharedItems {
  /** Fehlende oder aus dem Archiv geholte Übungen */
  exercises: { exercise: Exercise; flags: ExerciseFlags }[];
  templates: Template[];
  program: Program | null;
}

/**
 * Was davon hier noch fehlt, mit neuen Kennungen. Übungen mit gleichem Namen und Typ
 * werden wiederverwendet, ebenso Vorlagen mit gleichem Namen und Inhalt.
 */
export function sharedItems(lib: Library, shared: Shared, newId: () => string): SharedItems {
  const exercises: SharedItems['exercises'] = [];
  const ids = new Map<string, string>();
  const keyOf = (name: string, type: ExType) => `${type}:${fold(name)}`;
  const known = new Map<string, Exercise>();
  for (const x of lib.exercises) {
    const key = keyOf(x.name, exerciseType(lib, x));
    const old = known.get(key);
    if (!old || (isArchived(lib, old.id) && !isArchived(lib, x.id))) known.set(key, x);
  }
  for (const x of shared.exercises) {
    const key = keyOf(x.name, x.type);
    const found = known.get(key);
    const id = found?.id ?? newId();
    ids.set(x.id, id);
    if (!found) {
      const form = { ...newForm(x.name, x.domain), type: x.type, muscles: x.muscles, unilateral: x.unilateral, machine: x.machine, ...(x.machine && { bodyweight: false }) };
      const made = editedExercise(lib, undefined, id, form, form);
      known.set(key, made.exercise);
      exercises.push({ ...made, flags: { ...made.flags, type: x.type, domain: x.domain } });
    } else if (isArchived(lib, id) && !exercises.some((e) => e.exercise.id === id)) {
      const { archived: _archived, ...flags } = lib.profile.exerciseFlags[id];
      exercises.push({ exercise: found, flags: { ...flags, type: x.type } });
    }
  }
  const templates: Template[] = [];
  const templateIds = new Map<string, string>();
  for (const x of shared.templates) {
    const exerciseIds = [...new Set(x.exerciseIds.map((id) => ids.get(id)!))];
    const targets = x.targets && Object.fromEntries(Object.entries(x.targets).map(([old, goal]) => [ids.get(old)!, goal]));
    const there = lib.templates.find((y) => fold(y.name) === fold(x.name) && y.type === 'training' && y.exerciseIds.join() === exerciseIds.join() &&
      exerciseIds.every((e) => !targets?.[e] || same(targets[e], targetOf(y, e))));
    const id = there?.id ?? newId();
    templateIds.set(x.id, id);
    if (!there) templates.push({ id, name: x.name, type: 'training', exerciseIds, targets });
  }
  const { program } = shared;
  if (!program) return { exercises, templates, program: null };
  const days = daysOf(program).map((id) => (id ? templateIds.get(id) ?? null : null));
  const next = programOf({ name: program.name, inOrder: !!program.inOrder, days, active: false }, newId());
  const there = lib.programs.some((x) => fold(x.name) === fold(next.name) && !!x.inOrder === !!next.inOrder && daysOf(x).join() === days.join());
  return { exercises, templates, program: there ? null : next };
}

/** Namen für die Vorschau, je Übung. `isNew`: Gibt es hier noch nicht. */
export function sharedNames(lib: Library, shared: Shared, items: SharedItems): Map<string, { name: string; isNew: boolean }> {
  const fresh = new Set(items.exercises.filter((x) => !findExercise(lib, x.exercise.id)).map((x) => `${x.flags.type}:${fold(x.exercise.name)}`));
  return new Map(shared.exercises.map(({ id, name, type }) => [id, { name, isNew: fresh.has(`${type}:${fold(name)}`) }]));
}
