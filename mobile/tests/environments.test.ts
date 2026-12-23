import { DEV_SUPABASE, PROD_SUPABASE, PROD_SUPABASE_REF, resolveEnvironment } from '../config/environments';

it('ohne Angaben: Entwicklungs-App mit der Test-Datenbank, nie mit der echten', () => {
  expect(resolveEnvironment({})).toEqual({ variant: 'development', supabase: DEV_SUPABASE, webUrl: null });
  expect(JSON.stringify(DEV_SUPABASE)).not.toContain(PROD_SUPABASE_REF);
});

it('nur production bekommt die Produktiv-Datenbank', () => {
  expect(resolveEnvironment({ APP_VARIANT: 'production' }).supabase).toEqual(PROD_SUPABASE);
  expect(() => resolveEnvironment({ APP_VARIANT: 'prod' })).toThrow('Unbekannte');
});

it('Umgebungsvariablen können die Entwicklungs-App nicht umleiten', () => {
  const env = { DSCPLN_DEV_SUPABASE_URL: PROD_SUPABASE.url, DSCPLN_DEV_SUPABASE_ANON_KEY: PROD_SUPABASE.anonKey };
  expect(resolveEnvironment(env).supabase).toEqual(DEV_SUPABASE);
});
