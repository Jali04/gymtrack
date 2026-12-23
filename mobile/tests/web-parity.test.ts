// Was in beiden Apps gleich sein muss, wird direkt mit den Dateien der Web-App verglichen.
import { readFileSync } from 'fs';
import { join } from 'path';

import { PROD_SUPABASE } from '../config/environments';
import { HEALTH_CONSENT_TEXT, HEALTH_CONSENT_VERSION, hasHealthConsent } from '../src/core/consent';
import { DEFAULT_EXERCISES } from '../src/core/exercises';
import { fromWorkout, toWorkout } from '../src/core/rows';
import { finishWorkout } from '../src/core/workout';
import { library, strength, workout } from './fixtures';

const web = (file: string) => readFileSync(join(__dirname, '../../js', file), 'utf8');

it('Einwilligung: gleiche Version, gleicher Wortlaut', () => {
  const auth = web('auth.js');
  expect(auth).toContain(`HEALTH_CONSENT_VERSION = '${HEALTH_CONSENT_VERSION}'`);
  expect(auth).toContain(`HEALTH_CONSENT_TEXT_DE = '${HEALTH_CONSENT_TEXT.de}'`);
  expect(auth).toContain(`HEALTH_CONSENT_TEXT_EN = '${HEALTH_CONSENT_TEXT.en}'`);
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
