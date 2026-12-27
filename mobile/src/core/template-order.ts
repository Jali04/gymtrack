// Welche Vorlagen gerade gebraucht werden. Alles ist aus Programm und Verlauf abgeleitet, gespeichert wird dafür nichts.
import { daysOf, unitsOf } from './program';
import type { Library, Template } from './types';

/** So viele gelten immer als zuletzt benutzt, auch nach einer langen Pause. */
const KEEP = 4;
/** Danach gilt eine Vorlage als länger nicht benutzt. */
const OLD_MS = 56 * 86_400_000;

export interface TemplateGroups {
  program: Template[];
  recent: Template[];
  old: Template[];
}

export const trainingTemplates = (lib: Library): Template[] => lib.templates.filter((x) => x.type === 'training');

/** Vorlagen-ID → Beginn des letzten Trainings damit */
export function lastTrained(lib: Library): Map<string, number> {
  const last = new Map<string, number>();
  for (const w of lib.workouts) {
    if (w.templateId) last.set(w.templateId, Math.max(last.get(w.templateId) ?? 0, w.startTime));
  }
  return last;
}

/** Zuletzt trainierte zuerst. Eine neue ohne Training zählt ab ihrer letzten Änderung, sonst wäre sie gleich ganz unten. */
function byUse(lib: Library, templates: Template[]) {
  const last = lastTrained(lib);
  return templates
    .map((template) => ({ template, at: last.get(template.id) ?? template.updated_at ?? 0 }))
    .sort((a, b) => b.at - a.at);
}

/** Vorlagen des aktiven Programms in dessen Reihenfolge, jede einmal */
function inProgram(lib: Library): Template[] {
  const program = lib.programs.find((x) => x.id === lib.profile.activeProgramId);
  if (!program) return [];
  const all = trainingTemplates(lib);
  return [...new Set(unitsOf(daysOf(program)))].flatMap((id) => all.find((x) => x.id === id) ?? []);
}

/** Für die Seite mit allen. Die zuletzt benutzten bleiben auch nach einer langen Trainingspause oben. */
export function groupTemplates(lib: Library, now: number): TemplateGroups {
  const program = inProgram(lib);
  const rest = byUse(lib, trainingTemplates(lib).filter((x) => !program.includes(x)));
  const isRecent = (at: number, i: number) => i < KEEP || now - at < OLD_MS;
  return {
    program,
    recent: rest.filter((x, i) => isRecent(x.at, i)).map((x) => x.template),
    old: rest.filter((x, i) => !isRecent(x.at, i)).map((x) => x.template),
  };
}
