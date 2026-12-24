// Zwei Ganzkörper-Vorlagen für den Anfang. Gespeichert werden sie erst, wenn jemand sie übernimmt.
import { exerciseType, findExercise, fold, isArchived } from './exercises';
import type { Exercise, Library, Target, Template } from './types';

interface Slot {
  /** Übung, mit der die App startet. Fehlt sie, gilt der Name. */
  id?: string;
  name: 'squat' | 'bench' | 'pulldown' | 'curls' | 'deadlift' | 'row' | 'press';
  category: string;
  target: Required<Target>;
}
const target = (sets: number, repsMin: number, repsMax: number) => ({ sets, repsMin, repsMax });

export const STARTERS: { name: 'starterA' | 'starterB'; slots: Slot[] }[] = [
  {
    name: 'starterA',
    slots: [
      { id: 'e2', name: 'squat', category: 'Beine', target: target(3, 8, 12) },
      { id: 'e1', name: 'bench', category: 'Brust', target: target(3, 8, 12) },
      { name: 'pulldown', category: 'Rücken', target: target(3, 8, 12) },
      { id: 'e6', name: 'curls', category: 'Arme', target: target(2, 10, 15) },
    ],
  },
  {
    name: 'starterB',
    slots: [
      { id: 'e3', name: 'deadlift', category: 'Rücken', target: target(3, 6, 8) },
      { id: 'e1', name: 'bench', category: 'Brust', target: target(3, 8, 12) },
      { name: 'row', category: 'Rücken', target: target(3, 8, 12) },
      { id: 'e4', name: 'press', category: 'Schultern', target: target(2, 8, 12) },
    ],
  },
];

/** Namen der Übungen in allen Sprachen: So findet sich eine, die jemand schon angelegt hat. */
const NAMES: Record<Slot['name'], { de: string; en: string }> = {
  squat: { de: 'Kniebeugen', en: 'Squats' },
  bench: { de: 'Bankdrücken', en: 'Bench press' },
  pulldown: { de: 'Latzug', en: 'Lat pulldown' },
  curls: { de: 'Bizeps Curls', en: 'Bicep curls' },
  deadlift: { de: 'Kreuzheben', en: 'Deadlift' },
  row: { de: 'Rudern am Kabel', en: 'Seated cable row' },
  press: { de: 'Schulterdrücken', en: 'Shoulder press' },
};

/** `taken`: schon in dieser Vorlage, etwa weil jemand eine Startübung umbenannt hat */
function find(lib: Library, slot: Slot, taken: string[]): Exercise | undefined {
  const fits = (x: Exercise | undefined) => !!x && !taken.includes(x.id) && exerciseType(lib, x) === 'strength' && !isArchived(lib, x.id);
  const own = findExercise(lib, slot.id);
  if (fits(own)) return own;
  const names = Object.values(NAMES[slot.name]).map(fold);
  return lib.exercises.find((x) => names.includes(fold(x.name)) && fits(x));
}

/** So hießen die Übungen, wenn man die Vorlage jetzt übernimmt. */
export function starterNames(lib: Library, slots: Slot[], lang: 'de' | 'en'): string[] {
  const taken: string[] = [];
  return slots.map((slot) => {
    const known = find(lib, slot, taken);
    if (known) taken.push(known.id);
    return known?.name ?? NAMES[slot.name][lang];
  });
}

/** Vorlagen und die Übungen, die es dafür noch nicht gibt. */
export function starterItems(lib: Library, lang: 'de' | 'en', titles: string[], newId: () => string): { exercises: Exercise[]; templates: Template[] } {
  const created = new Map<string, Exercise>();
  const exerciseFor = (slot: Slot, taken: string[]): Exercise => {
    const known = find(lib, slot, taken) ?? created.get(slot.name);
    if (known) return known;
    const added: Exercise = { id: newId(), name: NAMES[slot.name][lang], category: slot.category, notes: null, domain: 'gym' };
    created.set(slot.name, added);
    return added;
  };
  // Sortiert wird später nach der Kennung. So bleibt A vor B.
  const ids = STARTERS.map(newId).sort();
  const templates = STARTERS.map(({ slots }, i): Template => {
    const chosen: { id: string; target: Target }[] = [];
    for (const slot of slots) chosen.push({ id: exerciseFor(slot, chosen.map((x) => x.id)).id, target: slot.target });
    return {
      id: ids[i], name: titles[i], type: 'training', domain: 'gym',
      exerciseIds: chosen.map((x) => x.id),
      targets: Object.fromEntries(chosen.map((x) => [x.id, x.target])),
    };
  });
  return { exercises: [...created.values()], templates };
}
