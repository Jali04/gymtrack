// Welche Vorlagen gerade gebraucht werden. Alles ist aus Programm und Verlauf abgeleitet, gespeichert wird dafür nichts.
import { daysOf, unitsOf } from './program';
import type { Library, Template } from './types';

/** So viele stehen mit „Starten“ auf der Trainingsseite. */
export const QUICK = 4;
/** So viele davon dürfen noch nie trainiert sein, solange es genug andere gibt. */
const QUICK_NEW = 2;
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
    .map((template) => ({ template, isNew: !last.has(template.id), at: last.get(template.id) ?? template.updated_at ?? 0 }))
    .sort((a, b) => b.at - a.at);
}

/** Vorlagen des aktiven Programms in dessen Reihenfolge, jede einmal */
function inProgram(lib: Library): Template[] {
  const program = lib.programs.find((x) => x.id === lib.profile.activeProgramId);
  if (!program) return [];
  const all = trainingTemplates(lib);
  return [...new Set(unitsOf(daysOf(program)))].flatMap((id) => all.find((x) => x.id === id) ?? []);
}

/**
 * Für den schnellen Start. `shown` steht schon oben als Karte. Sind es wenige, stehen alle da, sonst die
 * übrigen aus dem Programm, sonst die zuletzt benutzten. Die Reihenfolge bleibt die gewohnte, damit
 * „Starten“ nicht nach jedem Training woanders sitzt.
 */
export function quickTemplates(lib: Library, shown?: string): Template[] {
  const others = trainingTemplates(lib).filter((x) => x.id !== shown);
  if (others.length <= QUICK) return others;
  const planned = inProgram(lib).filter((x) => x.id !== shown);
  if (planned.length) return planned.slice(0, QUICK);
  const used = byUse(lib, others);
  // Eine eingelesene Sicherung oder eine getauschte Übung macht viele nie trainierte auf einmal „neu“. Die gewohnten bleiben trotzdem.
  const tooMany = used.filter((x) => x.isNew).slice(QUICK_NEW);
  const recent = new Set([...used.filter((x) => !tooMany.includes(x)), ...tooMany].slice(0, QUICK).map((x) => x.template.id));
  return others.filter((x) => recent.has(x.id));
}

/** Für die Seite mit allen. Die zuletzt benutzten bleiben auch nach einer langen Trainingspause oben. */
export function groupTemplates(lib: Library, now: number): TemplateGroups {
  const program = inProgram(lib);
  const rest = byUse(lib, trainingTemplates(lib).filter((x) => !program.includes(x)));
  const isRecent = (at: number, i: number) => i < QUICK || now - at < OLD_MS;
  return {
    program,
    recent: rest.filter((x, i) => isRecent(x.at, i)).map((x) => x.template),
    old: rest.filter((x, i) => !isRecent(x.at, i)).map((x) => x.template),
  };
}
