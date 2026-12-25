/** Reihenfolge der Tabs, in der Leiste und beim Wischen */
export const TABS = ['index', 'nutrition', 'history', 'progress', 'settings'] as const;
export type Tab = (typeof TABS)[number];

/** Ab diesem Teil der Breite zählt ein Wisch, ein schneller auch kürzer. */
const FAR = 0.2;
const FAST = 500;
const SHORT = 24;

/** Wischen im Kalender: 1 heißt weiter (nach links gewischt), -1 zurück, 0 zu wenig. */
export function swipeStep(moved: number, velocity: number, width: number): -1 | 0 | 1 {
  const quick = Math.abs(moved) > SHORT && Math.abs(velocity) > FAST && Math.sign(velocity) === Math.sign(moved);
  // Wer am Ende noch einmal zurückzieht, will bleiben.
  const back = Math.abs(velocity) > FAST && Math.sign(velocity) !== Math.sign(moved);
  if (back || (!quick && Math.abs(moved) < width * FAR)) return 0;
  return moved < 0 ? 1 : -1;
}
