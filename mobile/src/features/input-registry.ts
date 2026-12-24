// Merkt sich, welches Feld gerade offen ist, damit "Weiter" über der
// Zifferntastatur zum nächsten springen kann. Die iPhone-Zifferntastatur hat
// selbst keine Weiter-Taste.
import { Keyboard } from 'react-native';

export interface Measurable {
  measureInWindow(callback: (x: number, y: number, width: number, height: number) => void): void;
}

interface Focusable extends Measurable {
  focus(): void;
  blur(): void;
}

interface Focus {
  entry: number;
  index: number;
  column: number;
}

const inputs = new Map<string, Focusable>();
let focus: Focus | null = null;

const id = (entry: number, index: number, column: number) => `${entry}/${index}/${column}`;

/** Reihenfolge auf dem Bildschirm: Übung, Satz, Spalte. */
function ordered(): string[] {
  const rank = (key: string) => key.split('/').reduce((sum, part) => sum * 1000 + Number(part), 0);
  return [...inputs.keys()].sort((a, b) => rank(a) - rank(b));
}

export const inputRegistry = {
  set(entry: number, index: number, column: number, node: Focusable | null) {
    if (node) inputs.set(id(entry, index, column), node);
    else inputs.delete(id(entry, index, column));
  },
  focused(f: Focus) {
    focus = f;
  },
  /** Beim Wechsel kann das neue Feld schon gemeldet sein, dann bleibt es dabei. */
  blurred(f: Focus) {
    if (focus && id(focus.entry, focus.index, focus.column) === id(f.entry, f.index, f.column)) focus = null;
  },
  withOpen(run: (field: Measurable) => void) {
    const field = focus && inputs.get(id(focus.entry, focus.index, focus.column));
    if (field) run(field);
  },
  next() {
    const keys = ordered();
    // Aus einem anderen Zahlenfeld geht es beim ersten Satz weiter.
    if (!focus) return inputs.get(keys[0])?.focus();
    const next = keys[keys.indexOf(id(focus.entry, focus.index, focus.column)) + 1];
    if (next) inputs.get(next)?.focus();
    else inputRegistry.close();
  },
  /** Schließt die Tastatur und hakt den Satz des offenen Feldes ab. */
  check(run: (entry: number, index: number) => void) {
    const f = focus;
    inputRegistry.close();
    if (f) run(f.entry, f.index);
  },
  close() {
    if (focus) inputs.get(id(focus.entry, focus.index, focus.column))?.blur();
    Keyboard.dismiss();
    focus = null;
  },
};
