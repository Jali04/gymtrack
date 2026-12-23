// Programme: feste Wochentage oder der Reihe nach. Beides steht in `schedule`, damit
// die Web-App weiter etwas anzeigen kann.
import type { Library, Program, Template } from './types';

/** Montag bis Sonntag als Schlüssel in `schedule` */
const WEEK = ['1', '2', '3', '4', '5', '6', '0'];
export const MAX_UNITS = WEEK.length;

/** Vorlagen-ID oder null für Montag bis Sonntag */
export type Days = (string | null)[];

export interface ProgramForm {
  name: string;
  inOrder: boolean;
  days: Days;
  active: boolean;
}

export const daysOf = (program: Program): Days => WEEK.map((d) => (program.schedule[d] ? String(program.schedule[d]) : null));
export const unitsOf = (days: Days): string[] => days.filter((id) => id != null);

const SPREAD: number[][] = [[], [0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]];

/** Verteilt eine Reihenfolge auf die Woche, mit Pausen dazwischen. */
export const spread = (units: string[]): Days => {
  const days: Days = WEEK.map(() => null);
  SPREAD[Math.min(units.length, MAX_UNITS)].forEach((day, i) => (days[day] = units[i]));
  return days;
};

export const formOfProgram = (program: Program, active: boolean): ProgramForm => ({
  name: program.name, inOrder: !!program.inOrder, days: daysOf(program), active,
});

export function programOf(form: ProgramForm, id: string, old?: Program): Program {
  const schedule = { ...old?.schedule };
  WEEK.forEach((d, i) => {
    const template = form.days[i];
    if (template) schedule[d] = template;
    else delete schedule[d];
  });
  return { ...old, id, name: form.name.trim(), inOrder: form.inOrder, schedule };
}

export type Today =
  | { kind: 'none' }
  | { kind: 'rest'; program: Program }
  | { kind: 'template'; program: Program; template: Template };

const training = (lib: Library, id: string) => lib.templates.find((x) => x.id === id && x.type !== 'rest' && x.type !== 'couch');

/** Was heute ansteht: am Wochentag, oder der Reihe nach das Nächste. */
export function todaysPlan(lib: Library, now = new Date()): Today {
  const program = lib.programs.find((p) => p.id === lib.profile.activeProgramId);
  if (!program) return { kind: 'none' };
  if (program.inOrder) {
    const template = nextUnit(lib, program);
    return template ? { kind: 'template', program, template } : { kind: 'none' };
  }
  const id = program.schedule[String(now.getDay())];
  if (!id) return { kind: 'rest', program };
  if (!lib.templates.some((x) => x.id === String(id))) return { kind: 'none' }; // Vorlage gelöscht
  const template = training(lib, String(id));
  return template ? { kind: 'template', program, template } : { kind: 'rest', program };
}

/**
 * Die Vorlage nach der zuletzt trainierten. Steht eine mehrmals im Programm (A, B, A, C),
 * entscheidet die Reihenfolge der bisherigen Trainings, welche gemeint war.
 */
function nextUnit(lib: Library, program: Program): Template | undefined {
  const units = unitsOf(daysOf(program)).flatMap((id) => training(lib, id) ?? []);
  let last = -1;
  for (const w of [...lib.workouts].sort((a, b) => a.startTime - b.startTime)) {
    for (let step = 1; step <= units.length; step++) {
      const at = (last + step) % units.length;
      if (units[at].id !== w.templateId) continue;
      last = at;
      break;
    }
  }
  return units[(last + 1) % units.length];
}
