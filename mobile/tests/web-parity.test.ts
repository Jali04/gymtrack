// Was in beiden Apps gleich sein muss, wird direkt mit den Dateien der Web-App verglichen.
import { readFileSync } from 'fs';
import { join } from 'path';

import { PROD_SUPABASE } from '../config/environments';
import { HEALTH_CONSENT_TEXT, HEALTH_CONSENT_VERSION, hasHealthConsent } from '../src/core/consent';
import { DEFAULT_EXERCISES } from '../src/core/exercises';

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
