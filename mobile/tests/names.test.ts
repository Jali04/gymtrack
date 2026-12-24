// Englische Namen der Startübungen: nur Anzeige und Suche, gespeichert bleibt der deutsche Name.
import { DEFAULT_EXERCISES, emptyLibrary, findExercises, START_NAMES_EN } from '../src/core/exercises';
import { exerciseName, setLang } from '../src/lib/i18n';

afterEach(() => setLang('de'));

it('jede Startübung hat einen englischen Namen', () =>
  expect(Object.keys(START_NAMES_EN)).toEqual(DEFAULT_EXERCISES.map((x) => x.name)));

it('zeigt ihn nur auf Englisch, eigene Namen bleiben', () => {
  expect(exerciseName('Bankdrücken')).toBe('Bankdrücken');
  setLang('en');
  expect(exerciseName('Bankdrücken')).toBe('Bench press');
  expect(exerciseName('Mein Rudern')).toBe('Mein Rudern');
  expect(exerciseName('constructor')).toBe('constructor');
});

it('findet Übungen über beide Namen', () => {
  expect(findExercises(emptyLibrary(), 'bench').map((x) => x.id)).toEqual(['e1']);
  expect(findExercises(emptyLibrary(), 'bankdr').map((x) => x.id)).toEqual(['e1']);
});

it('ein eigener Name wie „constructor“ stört die Suche nicht', () => {
  const lib = emptyLibrary();
  lib.exercises = [...lib.exercises, { id: 'x', name: 'constructor', category: '' }];
  expect(findExercises(lib, 'constr').map((x) => x.id)).toEqual(['x']);
  expect(findExercises(lib, 'bench').map((x) => x.id)).toEqual(['e1']);
});
