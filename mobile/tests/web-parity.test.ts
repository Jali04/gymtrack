// Was in beiden Apps gleich sein muss, wird direkt mit den Dateien der Web-App verglichen.
import { readFileSync } from 'fs';
import { join } from 'path';

import { PROD_SUPABASE } from '../config/environments';
import { HEALTH_CONSENT_TEXT, HEALTH_CONSENT_VERSION, hasHealthConsent } from '../src/core/consent';
import { editedExercise, formOf, withType } from '../src/core/exercise-edit';
import { DEFAULT_EXERCISES, exerciseDomain, exerciseType, START_EXERCISES } from '../src/core/exercises';
import { CATEGORY_MUSCLES, LEGACY_GROUPS, MUSCLE_GROUPS, MUSCLE_KEYWORDS, SPECIFIC_MUSCLES } from '../src/core/muscle-data';
import { detectedMuscles, groupShares, ownMuscles } from '../src/core/muscles';
import { REGIONS, regionOf } from '../src/core/regions';
import { fromWorkout, toWorkout } from '../src/core/rows';
import { finishWorkout } from '../src/core/workout';
import { EX_TYPES } from '../src/core/types';
import { library, strength, workout } from './fixtures';

const web = (file: string) => readFileSync(join(__dirname, '../../js', file), 'utf8');

it('Einwilligung: gleiche Version, gleicher Wortlaut', () => {
  const auth = web('auth.js');
  expect(auth).toContain(`HEALTH_CONSENT_VERSION = '${HEALTH_CONSENT_VERSION}'`);
  expect(auth).toContain(`HEALTH_CONSENT_TEXT_DE = '${HEALTH_CONSENT_TEXT.de}'`);
  expect(auth).toContain(`HEALTH_CONSENT_TEXT_EN = '${HEALTH_CONSENT_TEXT.en}'`);
  for (const age of ['Ich bin mindestens 18 Jahre alt.', 'I am at least 18 years old.']) {
    expect(auth).toContain(`age: '${age}'`);
    expect(readFileSync(join(__dirname, '../src/lib/i18n.ts'), 'utf8')).toContain(`consentAge: '${age}'`);
  }
});

it('Einwilligung: ältere, fehlende oder unvollständige zählen nicht, neuere schon', () => {
  const user = (version?: string, age: unknown = true) => ({ user_metadata: { consent_health_version: version, age_confirmed_18: age } });
  expect(hasHealthConsent(user(HEALTH_CONSENT_VERSION))).toBe(true);
  expect(hasHealthConsent(user('2027-05-01'))).toBe(true);
  expect(hasHealthConsent(user('2026-01-01'))).toBe(false);
  expect(hasHealthConsent(user(HEALTH_CONSENT_VERSION, 'true'))).toBe(false);
  expect(hasHealthConsent(user())).toBe(false);
  expect(hasHealthConsent(null)).toBe(false);
});

it('Produktiv-Datenbank: gleiche Adresse und gleicher Schlüssel', () => {
  const config = web('config.js');
  expect(config).toContain(PROD_SUPABASE.url);
  expect(config).toContain(PROD_SUPABASE.anonKey);
});

it('Standardübungen: gleiche IDs, Namen und Kategorien', () => {
  const block = web('db.js').match(/DEFAULT_EXERCISES = (\[[\s\S]*?\]);/)![1];
  expect(DEFAULT_EXERCISES).toEqual(new Function(`return ${block}`)());
});

it('die Web-App liest und schreibt ein Training aus dieser App unverändert', () => {
  const code = web('sync.js');
  const mappings = code.slice(0, code.indexOf('\n};', code.indexOf('const SYNC_MAPPINGS')) + 3);
  const mapping = new Function(`${mappings}; return SYNC_MAPPINGS.workouts`)();
  const mine = finishWorkout(library(), workout({ exercises: [{ exId: 'e1', sets: [strength(80, 8)] }, { isCustom: true, customName: 'Frei', sets: [strength(0, 12)] }] }));
  const row = fromWorkout(mine, 'anna');
  const inWeb = mapping.toLocal(row);
  expect(inWeb.exercises).toEqual(mine.exercises);
  expect(toWorkout(mapping.toDb(inWeb))).toEqual(toWorkout(row));
});

describe('Muskeln', () => {
  const data = new Function(`const globalThis = {}; ${web('muscleData.js')}; return globalThis.DSCPLN_MUSCLE_DATA`)();

  it('gleiche Gruppen, Schlagwörter und Einzelmuskeln', () => {
    expect(MUSCLE_GROUPS).toEqual(data.groups);
    expect(LEGACY_GROUPS).toEqual(data.legacy);
    expect(MUSCLE_KEYWORDS).toEqual(data.keywords);
    expect(CATEGORY_MUSCLES).toEqual(data.categoryDefaults);
    const specific = Object.entries(SPECIFIC_MUSCLES).flatMap(([group, muscles]) => muscles.map((m) => [m.id, group, m.de, m.en]));
    // Was im Gym lateinisch heißt, zeigt die Web-App auch auf Deutsch so.
    const named = data.catalog.map(([id, group, de, en]: string[]) => [id, group, data.gymNameFirst.includes(id) ? en : de, en]);
    expect(specific.sort()).toEqual(named.sort());
  });

  it('gleiche Regionen und dieselbe Region je Übung', () => {
    const code = web('exerciseTypes.js');
    const inWeb = new Function('getExType', 'getExerciseMuscles', 'getExerciseDomain', 'DOMAIN_MOBILITY',
      `${code.slice(code.indexOf('const EX_GROUPS'), code.indexOf('// Übungen nach Region gruppiert'))}; return { EX_GROUPS, getExGroup }`);
    const lib = library();
    lib.exercises = [
      ...lib.exercises,
      ...['Dips', 'Kreuzheben', 'Klimmzug', 'Reverse-Butterfly', 'Upright Row', 'Laufband', 'Plank', 'Nichts'].map((name, i) => ({ id: `r${i}`, name, category: name === 'Laufband' ? 'Cardio' : '' })),
      { id: 'gleich', name: 'Gleichstand', category: '' }, { id: 'summe', name: 'Summe', category: '' },
    ] as any;
    lib.profile.exerciseFlags = { ...lib.profile.exerciseFlags, gleich: { muscles: { abs: 1, chest: 1 } }, summe: { muscles: { chest: 1, biceps: 1, triceps: 0.5 } } };
    const w = inWeb((x: any) => exerciseType(lib, x), (x: any) => groupShares(lib, ownMuscles(lib, x) ?? detectedMuscles(lib, x)), (x: any) => exerciseDomain(lib, x), 'mobility');
    const regions = w.EX_GROUPS.filter((g: any) => g.muscles || g.key === 'cardio');
    expect(REGIONS.map((r) => [r.id, r.de, r.en, r.groups])).toEqual(regions.map((g: any) => [g.key, g.de, g.en, g.muscles ?? []]));
    for (const ex of lib.exercises) {
      const key = w.getExGroup(ex);
      expect([ex.name, regionOf(lib, ex)]).toEqual([ex.name, ['mobility', 'other'].includes(key) ? null : key]);
    }
    expect(['gleich', 'summe'].map((id) => regionOf(lib, lib.exercises.find((x) => x.id === id)!))).toEqual(['chest', 'arms']);
  });

  it('gleiche Zuordnung wie in der Web-App', () => {
    const settings = {
      categoryMuscles: { Eigene: { back: 1, m_soleus: 0.5 } },
      customMuscles: [{ id: 'c_1', name: 'Hals', group: 'upper_back' }, { id: 'c_2', name: 'X', group: 'weg' }],
    };
    const exercises = [
      ['a', 'Reverse-Butterfly', 'Schultern', { shoulders: 1 }], ['b', 'Schulterpresse X', '', { shoulders: 1 }],
      ['c', 'Leg-Curls-Machine', ''], ['d', 'Unbekannt', 'Eigene'], ['e', 'Unbekannt', 'Beine'], ['f', 'Unbekannt', 'Rear Delts'],
      ['g', 'Bankdrücken', 'Brust', { c_1: 0.5, c_2: 1, m_brachialis: 1, biceps: 0.5 }], ['h', 'Bankdrücken', '', { weg: 1 }], ['i', 'Nichts', ''],
      ['j', 'Dips (Maschine)', ''], ['k', 'Rudern', 'Eigene', { chest: 0 }],
    ].map(([id, name, category, muscles]) => ({ ex: { id, name, category } as any, muscles }));
    const flags = Object.fromEntries(exercises.map(({ ex, muscles }) => [ex.id, muscles ? { muscles } : {}])) as any;
    const inWeb = new Function('db', 'DSCPLN_MUSCLE_DATA',
      `const window = {}; ${web('muscles.js')}; ${web('muscleCatalog.js')}; return getExerciseMuscles`)({ settings, exerciseFlags: flags }, data);
    const lib = library();
    lib.profile = { ...lib.profile, settings, exerciseFlags: flags };
    for (const { ex } of exercises) {
      expect([ex.id, groupShares(lib, ownMuscles(lib, ex) ?? detectedMuscles(lib, ex))]).toEqual([ex.id, inWeb(ex)]);
    }
  });
});

it('Übung ändern: gleicher Typ, Bereich und gleiche Kategorie wie in der Web-App', () => {
  const code = web('db.js');
  const part = (from: string, to: string) => code.slice(code.indexOf(from), code.indexOf(to, code.indexOf(from)));
  const saved = web('exercises.js').match(/function _domainForSavedExercise[\s\S]*?\n}/)![0];
  const names = 'getExType, getExerciseDomain, legacyCategoryForType, legacyCategoryMatches, _domainForSavedExercise';
  const inWeb = new Function('db', `const window = {};
    ${part('const EX_TYPES', 'function refreshExerciseDomains').replace(/\/\*[^*]*$/, '')}; ${saved}; return { ${names} }`);
  let compared = 0;
  for (const category of ['', 'Brust', 'Cardio', 'Dehnen', 'Mobility', 'Eigene Zeit']) {
    for (const oldType of [undefined, ...EX_TYPES]) for (const oldDomain of [undefined, 'gym', 'mobility'] as const) for (const type of EX_TYPES) {
      const ex = { id: 'a', name: 'X', category };
      const flags: any = { a: { ...(oldType && { type: oldType }), ...(oldDomain && { domain: oldDomain }) } };
      const customCategories = { 'Eigene Zeit': 'time' };
      const w = inWeb({ exerciseFlags: flags, customCategories, exercises: [ex] });
      const lib = library({ exercises: [ex] });
      lib.profile = { ...lib.profile, exerciseFlags: flags, customCategories };
      const before = formOf(lib, ex);
      expect([before.type, before.domain]).toEqual([w.getExType(ex), w.getExerciseDomain(ex)]);
      // Kraft in Mobility kennt das Formular der Web-App nicht. Hier bleibt sie, solange man den Typ nicht ändert.
      if (type === before.type && type === 'strength' && before.domain === 'mobility') continue;
      const { exercise, flags: next } = editedExercise(lib, ex, 'a', before, { ...withType(before, type, before), name: 'Y' });
      const domain = w._domainForSavedExercise(type, before.domain);
      const after = { ...lib, exercises: [exercise], profile: { ...lib.profile, exerciseFlags: { a: next } } };
      expect([exerciseType(after, exercise), exerciseDomain(after, exercise), exercise.domain, exercise.category]).toEqual(
        [type, domain, domain, w.legacyCategoryMatches(category, type, domain) ? category : w.legacyCategoryForType(type, domain)]);
      compared++;
    }
  }
  expect(compared).toBeGreaterThan(400);
  expect(START_EXERCISES.map((x) => x.domain)).toEqual(DEFAULT_EXERCISES.map((x) => inWeb({}).getExerciseDomain(x)));
});
