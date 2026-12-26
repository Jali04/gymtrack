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

describe('App-ID', () => {
  const before = { ...process.env };
  afterEach(() => { process.env = { ...before }; });
  const build = (env: Record<string, string>) => {
    process.env = { ...before, ...env };
    let config: any;
    jest.isolateModules(() => { config = require('../app.config').default; });
    return config;
  };

  it('die App mit der echten Datenbank ist eine eigene App neben der Dev-App', () => {
    const dev = build({ APP_VARIANT: 'development' });
    const own = build({ APP_VARIANT: 'production', DSCPLN_APP_ID: 'app.dscpln.privat' });
    expect(own.ios.bundleIdentifier).toBe('app.dscpln.privat');
    expect(own.name).not.toBe(dev.name);
    expect(own.scheme).not.toBe(dev.scheme);
    expect(own.icon).not.toBe(dev.icon);
    expect(own.extra.environment.supabase).toEqual(PROD_SUPABASE);
  });

  it('ohne ID oder mit der ID der Dev-App gibt es keinen Build mit der echten Datenbank', () => {
    expect(() => build({ APP_VARIANT: 'production', DSCPLN_APP_ID: '' })).toThrow('DSCPLN_APP_ID fehlt');
    expect(() => build({ APP_VARIANT: 'production', DSCPLN_APP_ID: 'app.dscpln.dev' })).toThrow('andere App-ID');
  });
});
