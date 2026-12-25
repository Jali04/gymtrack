import { readFileSync } from 'fs';
import { join } from 'path';

import { TABS, tabAfterSwipe } from '../src/core/tabs';

it.each([
  ['nach links zur nächsten Seite', 'index', -150, -100, 'nutrition'],
  ['nach rechts zurück', 'progress', 150, 100, 'history'],
  ['kurz, aber schnell', 'index', -40, -900, 'nutrition'],
  ['kurz und langsam', 'index', -40, -100, null],
  ['weit, am Ende aber zurückgezogen', 'index', -200, 700, null],
  ['vor der ersten Seite', 'index', 200, 100, null],
  ['nach der letzten Seite', 'settings', -200, -900, null],
  ['abgebrochen', 'history', 0, 0, null],
] as const)('%s', (_name, tab, moved, velocity, next) => expect(tabAfterSwipe(tab, moved, velocity, 390)).toBe(next));

it('gleiche Reihenfolge wie in der Tab-Leiste', () => {
  const bar = readFileSync(join(__dirname, '../src/app/(tabs)/_layout.tsx'), 'utf8');
  expect([...bar.matchAll(/Trigger name="(\w+)"/g)].map((m) => m[1])).toEqual([...TABS]);
});
