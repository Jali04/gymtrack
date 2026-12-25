// Die Muskelkarte kennt jede Gruppe, bei Mann und Frau.
import { MUSCLE_GROUPS } from '../src/core/muscle-data';
import { FIGURES, type Figure } from '../src/ui/body-figures';

const ids = MUSCLE_GROUPS.map((g) => g.id).sort();

it.each(['male', 'female'] as const)('%s: jede Muskelgruppe hat eine Fläche, keine ist unbekannt', (sex) => {
  const shown = [...FIGURES[sex].front.muscles, ...FIGURES[sex].back.muscles];
  expect([...new Set(shown.map((m) => m.muscle))].sort()).toEqual(ids);
  // Links und rechts, und jede Fläche liegt in ihrem Bild.
  for (const figure of [FIGURES[sex].front, FIGURES[sex].back]) {
    for (const { muscle, d } of figure.muscles) {
      expect(figure.muscles.filter((m) => m.muscle === muscle).length % 2).toBe(0);
      const points = [...d.matchAll(/(-?\d+),(-?\d+)/g)];
      expect(points.length).toBeGreaterThan(2);
      expect(points.every(([, x, y]) => +x >= 0 && +x <= figure.width && +y >= 0 && +y <= figure.height)).toBe(true);
    }
  }
});

/** Abstand der Flächen eines Muskels von der Körpermitte */
const fromMiddle = (figure: Figure, muscle: string) => {
  const xs = figure.muscles.filter((m) => m.muscle === muscle).flatMap(({ d }) => [...d.matchAll(/(-?\d+),-?\d+/g)].map(([, x]) => Math.abs(+x - figure.width / 2)));
  return xs.reduce((a, b) => a + b, 0) / xs.length;
};

it.each(['male', 'female'] as const)('%s: Adduktoren liegen innen am Oberschenkel', (sex) => {
  const { front, back } = FIGURES[sex];
  expect(fromMiddle(front, 'adductors')).toBeLessThan(fromMiddle(front, 'quads'));
  expect(fromMiddle(back, 'adductors')).toBeLessThan(fromMiddle(back, 'hamstrings'));
});

it('Mann und Frau zeigen auf jeder Seite dieselben Gruppen', () => {
  const groups = (figure: Figure) => [...new Set(figure.muscles.map((m) => m.muscle))].sort();
  expect(groups(FIGURES.female.front)).toEqual(groups(FIGURES.male.front));
  expect(groups(FIGURES.female.back)).toEqual(groups(FIGURES.male.back));
});
