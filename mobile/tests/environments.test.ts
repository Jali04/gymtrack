import { DEV_SUPABASE, PROD_SUPABASE, PROD_SUPABASE_REF, resolveEnvironment } from '../config/environments';

const devUrl = 'https://abcdefghijklmnopqrst.supabase.co';

it('ohne Angaben: Entwicklungs-App mit der Test-Datenbank, nie mit der echten', () => {
  expect(resolveEnvironment({})).toEqual({ variant: 'development', supabase: DEV_SUPABASE, webUrl: null });
  expect(JSON.stringify(DEV_SUPABASE)).not.toContain(PROD_SUPABASE_REF);
});

it('nur production bekommt die Produktiv-Datenbank', () => {
  expect(resolveEnvironment({ APP_VARIANT: 'production' }).supabase).toEqual(PROD_SUPABASE);
  expect(() => resolveEnvironment({ APP_VARIANT: 'prod' })).toThrow('Unbekannte');
});

it.each([
  ['Prod-Adresse', { DSCPLN_DEV_SUPABASE_URL: `https://${PROD_SUPABASE_REF}.supabase.co`, DSCPLN_DEV_SUPABASE_ANON_KEY: 'sb_publishable_x' }],
  ['Prod-Adresse in Großbuchstaben', { DSCPLN_DEV_SUPABASE_URL: `https://${PROD_SUPABASE_REF.toUpperCase()}.supabase.co`, DSCPLN_DEV_SUPABASE_ANON_KEY: 'sb_publishable_x' }],
  ['ohne https', { DSCPLN_DEV_SUPABASE_URL: devUrl.replace('https', 'http'), DSCPLN_DEV_SUPABASE_ANON_KEY: 'sb_publishable_x' }],
  ['Prod-Schlüssel', { DSCPLN_DEV_SUPABASE_URL: devUrl, DSCPLN_DEV_SUPABASE_ANON_KEY: PROD_SUPABASE.anonKey }],
  ['geheimer Schlüssel', { DSCPLN_DEV_SUPABASE_URL: devUrl, DSCPLN_DEV_SUPABASE_ANON_KEY: 'sb_secret_x' }],
  ['nur die Hälfte', { DSCPLN_DEV_SUPABASE_URL: devUrl }],
])('Entwicklungs-App bricht ab: %s', (_name, env) => {
  expect(() => resolveEnvironment(env)).toThrow();
});

it('nimmt ein eigenes Dev-Projekt an', () => {
  const env = { DSCPLN_DEV_SUPABASE_URL: devUrl, DSCPLN_DEV_SUPABASE_ANON_KEY: 'sb_publishable_x' };
  expect(resolveEnvironment(env).supabase).toEqual({ url: devUrl, anonKey: 'sb_publishable_x' });
});
