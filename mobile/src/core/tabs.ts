export const TABS = ['index', 'nutrition', 'history', 'progress', 'settings'] as const;
export type Tab = (typeof TABS)[number];

/** Ab diesem Teil der Breite wechselt die Seite. Ein schneller, kurzer Wisch reicht auch. */
const FAR = 0.25;
const FAST = 500;
const SHORT = 24;

/** Wohin ein Wisch führt. Nach links geht es zur Seite rechts davon, am Ende der Leiste bleibt es stehen. */
export function tabAfterSwipe(tab: Tab, moved: number, velocity: number, width: number): Tab | null {
  const quick = Math.abs(moved) > SHORT && Math.abs(velocity) > FAST && Math.sign(velocity) === Math.sign(moved);
  // Wer am Ende noch einmal zurückzieht, will bleiben.
  const back = Math.abs(velocity) > FAST && Math.sign(velocity) !== Math.sign(moved);
  if (back || (!quick && Math.abs(moved) < width * FAR)) return null;
  return TABS[TABS.indexOf(tab) - Math.sign(moved)] ?? null;
}
