import { emptyLibrary } from '../src/core/exercises';
import { groupTemplates, lastTrained } from '../src/core/template-order';
import type { Library, Template } from '../src/core/types';
import { DAY, library, NOW, workout } from './fixtures';

const template = (id: string, patch: Partial<Template> = {}): Template => ({ id, name: id, type: 'training', exerciseIds: ['e1'], ...patch });
const many = (...ids: string[]) => ids.map((id) => template(id));
const trained = (templateId: string, daysAgo: number) => workout({ id: `${templateId}-${daysAgo}`, templateId, daysAgo });
const withProgram = (schedule: Record<string, string>, patch: Partial<Library>): Library =>
  library({ ...patch, programs: [{ id: 'p', name: 'Plan', schedule }], profile: { ...emptyLibrary().profile, activeProgramId: 'p' } });
const ids = (list: Template[]) => list.map((x) => x.id);

test('Zuletzt trainiert kommt aus dem Verlauf, egal in welcher Reihenfolge er liegt', () => {
  const last = lastTrained(library({ workouts: [trained('a', 9), trained('a', 2), trained('a', 5), workout({ daysAgo: 1 })] }));
  expect([...last]).toEqual([['a', NOW - 2 * DAY]]);
});

describe('Seite mit allen Vorlagen', () => {
  test('Ruhetage im Programm, ein fehlendes Programm und keine Vorlagen stören nicht', () => {
    const templates = [...many('a'), template('r', { type: 'rest' })];
    expect(ids(groupTemplates(withProgram({ 1: 'a', 2: 'r' }, { templates }), NOW).program)).toEqual(['a']);
    expect(ids(groupTemplates(library({ templates }), NOW).recent)).toEqual(['a']);
    expect(groupTemplates({ ...withProgram({}, { templates }), programs: [] }, NOW)).toMatchObject({ program: [], old: [] });
    expect(groupTemplates(library(), NOW)).toEqual({ program: [], recent: [], old: [] });
  });

  test('eine Vorlage, die mehrmals im Programm steht, kommt nur einmal, in dessen Reihenfolge', () => {
    expect(ids(groupTemplates(withProgram({ 1: 'c', 3: 'a', 5: 'c', 6: 'weg' }, { templates: many('a', 'b', 'c') }), NOW).program)).toEqual(['c', 'a']);
  });

  test('teilt in Programm, zuletzt benutzt und länger nicht benutzt', () => {
    const lib = withProgram({ 1: 'a' }, {
      templates: many('a', 'b', 'c', 'd', 'e', 'f', 'g'),
      workouts: [trained('a', 200), trained('b', 5), trained('c', 4), trained('d', 3), trained('e', 2), trained('f', 55), trained('g', 57)],
    });
    const { program, recent, old } = groupTemplates(lib, NOW);
    expect([ids(program), ids(recent), ids(old)]).toEqual([['a'], ['e', 'd', 'c', 'b', 'f'], ['g']]);
  });

  test('nach einer langen Pause bleiben die letzten vier oben, und keine geht verloren', () => {
    const all = ['a', 'b', 'c', 'd', 'e', 'f'];
    const lib = library({ templates: many(...all), workouts: all.map((id, i) => trained(id, 200 + i)) });
    const { recent, old } = groupTemplates(lib, NOW);
    expect([ids(recent), ids(old)]).toEqual([['a', 'b', 'c', 'd'], ['e', 'f']]);
  });

  test('eine neue ohne Training steht nach ihrer letzten Änderung dabei, nicht ganz unten', () => {
    const lib = library({ templates: [...many('a', 'b'), template('neu', { updated_at: NOW - 3 * DAY })], workouts: [trained('a', 1), trained('b', 5)] });
    expect(ids(groupTemplates(lib, NOW).recent)).toEqual(['a', 'neu', 'b']);
  });
});
