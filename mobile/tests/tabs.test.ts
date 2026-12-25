import { readdirSync } from 'fs';
import { join } from 'path';

import { swipeStep, TABS } from '../src/core/tabs';

it.each([
  ['nach links weiter', -150, -100, 1],
  ['nach rechts zurück', 150, 100, -1],
  ['kurz, aber schnell', -40, -900, 1],
  ['kurz und langsam', -40, -100, 0],
  ['weit, am Ende aber zurückgezogen', -200, 700, 0],
  ['abgebrochen', 0, 0, 0],
])('%s', (_name, moved, velocity, step) => expect(swipeStep(moved, velocity, 390)).toBe(step));

it('jeder Tab hat genau eine Seite', () => {
  const pages = readdirSync(join(__dirname, '../src/app/(tabs)')).filter((f) => f !== '_layout.tsx');
  expect(pages.sort()).toEqual(TABS.map((tab) => `${tab}.tsx`).sort());
});
