import { emptyLibrary } from '../src/core/exercises';
import { groupTemplates, lastTrained, QUICK, quickTemplates } from '../src/core/template-order';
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

describe('Schnellstart auf der Trainingsseite', () => {
  test('wenige Vorlagen stehen alle da, ohne die von heute', () => {
    const lib = library({ templates: [...many('a', 'b', 'c', 'd', 'e'), template('r', { type: 'rest' })] });
    expect(ids(quickTemplates(lib, 'c'))).toEqual(['a', 'b', 'd', 'e']);
  });

  test('sonst die zuletzt benutzten, in der gewohnten Reihenfolge', () => {
    const lib = library({
      templates: many('a', 'b', 'c', 'd', 'e', 'f'),
      workouts: [trained('f', 1), trained('b', 2), trained('e', 3), trained('a', 4), trained('c', 90)],
    });
    expect(ids(quickTemplates(lib))).toEqual(['a', 'b', 'e', 'f']);
  });

  test('eine neue ohne Training ist gleich dabei', () => {
    const lib = library({
      templates: [...many('a', 'b', 'c', 'd', 'e'), template('neu', { updated_at: NOW })],
      workouts: ['a', 'b', 'c', 'd', 'e'].map((id, i) => trained(id, i + 1)),
    });
    expect(ids(quickTemplates(lib))).toEqual(['a', 'b', 'c', 'neu']);
  });

  test('viele nie trainierte auf einmal verdrängen die gewohnten nicht', () => {
    const fresh = ['n1', 'n2', 'n3', 'n4'].map((id, i) => template(id, { updated_at: NOW - i }));
    const both = library({ templates: [...fresh, ...many('a', 'b', 'c')], workouts: ['a', 'b', 'c'].map((id, i) => trained(id, i + 1)) });
    expect(ids(quickTemplates(both))).toEqual(['n1', 'n2', 'a', 'b']);
    // Ohne andere füllen sie alle Plätze.
    const only = library({ templates: [...fresh, template('n5', { updated_at: 1 }), template('a')], workouts: [trained('a', 1)] });
    expect(ids(quickTemplates(only))).toEqual(['n1', 'n2', 'n3', 'a']);
  });

  test('mit Programm dessen übrige Vorlagen, jede einmal und höchstens vier', () => {
    const templates = many('a', 'b', 'c', 'd', 'e', 'f', 'g');
    expect(ids(quickTemplates(withProgram({ 1: 'c', 3: 'a', 5: 'c', 6: 'weg' }, { templates, workouts: [trained('g', 1)] }), 'c'))).toEqual(['a']);
    expect(quickTemplates(withProgram({ 1: 'a', 2: 'b', 3: 'c', 4: 'd', 5: 'e', 6: 'f' }, { templates }))).toHaveLength(QUICK);
  });

  test('besteht das Programm nur aus der von heute, kommen die zuletzt benutzten', () => {
    const lib = withProgram({ 1: 'a' }, { templates: many('a', 'b', 'c', 'd', 'e', 'f'), workouts: [trained('f', 1)] });
    expect(ids(quickTemplates(lib, 'a'))).toContain('f');
    expect(quickTemplates(lib, 'a')).toHaveLength(QUICK);
  });
});

describe('Seite mit allen Vorlagen', () => {
  test('Ruhetage im Programm, ein fehlendes Programm und keine Vorlagen stören nicht', () => {
    const templates = [...many('a'), template('r', { type: 'rest' })];
    expect(ids(groupTemplates(withProgram({ 1: 'a', 2: 'r' }, { templates }), NOW).program)).toEqual(['a']);
    expect(groupTemplates({ ...withProgram({}, { templates }), programs: [] }, NOW)).toMatchObject({ program: [], old: [] });
    expect(groupTemplates(library(), NOW)).toEqual({ program: [], recent: [], old: [] });
    expect(quickTemplates(library())).toEqual([]);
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
});
