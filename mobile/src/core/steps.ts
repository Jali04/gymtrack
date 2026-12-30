import { dayKey, shiftDay } from './ease';

/** Tag wie 2026-12-28 → Schritte */
export type StepDays = Record<string, number>;

/** So weit zurück zeigt die App Schritte aus Apple Health. */
export const HEALTH_DAYS = 90;
/** Weiter zurück gibt der Schrittzähler des iPhones nichts heraus. */
export const PHONE_DAYS = 7;

/** Der älteste Tag kommt vom Schrittzähler oft nur noch zum Teil. Deshalb gilt die größere Zahl. */
export function mergeSteps(saved: StepDays, fresh: StepDays): StepDays {
  const days = { ...saved };
  for (const [day, n] of Object.entries(fresh)) if (n > 0) days[day] = Math.max(days[day] ?? 0, Math.round(n));
  return days;
}

export interface StepDay { day: string; steps: number | null }

/** Die letzten Tage bis heute, älteste zuerst. null = keine Angabe, das ist etwas anderes als 0. */
export const lastDays = (days: StepDays, count: number, now = Date.now()): StepDay[] => {
  const today = dayKey(now);
  return Array.from({ length: count }, (_, i) => shiftDay(today, i - count + 1)).map((day) => ({ day, steps: days[day] ?? null }));
};

/** Schnitt der ganzen Tage mit Angabe. Heute fehlt, der Tag ist noch nicht vorbei. */
export function averageSteps(list: StepDay[], now = Date.now()): number | null {
  const full = list.filter((x) => x.steps != null && x.day !== dayKey(now));
  return full.length ? Math.round(full.reduce((sum, x) => sum + x.steps!, 0) / full.length) : null;
}
