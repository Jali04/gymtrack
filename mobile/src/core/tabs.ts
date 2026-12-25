export const TABS = ['index', 'nutrition', 'history', 'progress', 'settings'] as const;
export type Tab = (typeof TABS)[number];

/** Ab diesem Teil der Breite wechselt die Seite. Ein schneller, kurzer Wisch reicht auch. Gezählt wird erst, wenn die Geste nach 20 Punkten beginnt. */
const FAR = 0.2;
const FAST = 500;
const SHORT = 24;

/** 1 heißt weiter (nach links gewischt), -1 zurück, 0 zu wenig. */
export function swipeStep(moved: number, velocity: number, width: number): -1 | 0 | 1 {
  const quick = Math.abs(moved) > SHORT && Math.abs(velocity) > FAST && Math.sign(velocity) === Math.sign(moved);
  // Wer am Ende noch einmal zurückzieht, will bleiben.
  const back = Math.abs(velocity) > FAST && Math.sign(velocity) !== Math.sign(moved);
  if (back || (!quick && Math.abs(moved) < width * FAR)) return 0;
  return moved < 0 ? 1 : -1;
}

/** Wohin ein Wisch führt. Nach links geht es zur Seite rechts davon, am Ende der Leiste bleibt es stehen. */
export function tabAfterSwipe(tab: Tab, moved: number, velocity: number, width: number): Tab | null {
  const step = swipeStep(moved, velocity, width);
  return step ? TABS[TABS.indexOf(tab) + step] ?? null : null;
}
