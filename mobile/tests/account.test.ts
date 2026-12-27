// Konto anlegen, Passwort, Konto löschen: mit nachgebauter Anmeldung.
import { authProblem, passwordProblem } from '../src/core/auth-problem';
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';

const mockDisk = new Map<string, string>();
const mockAuth: Record<string, any> = {};
const mockInvoke = jest.fn();
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => void mockDisk.set(k, v), remove: (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
jest.mock('../src/lib/supabase', () => ({ supabase: { auth: mockAuth, functions: { invoke: mockInvoke }, from: require('./fake-db').fakeDb().client.from } }));

const consent = { consent_health_version: HEALTH_CONSENT_VERSION, age_confirmed_18: true };
const user = { id: 'u1', email: 'test@example.com', user_metadata: consent };
const offline = { name: 'AuthRetryableFetchError', status: 0 };

function boot() {
  jest.resetModules();
  const store = require('../src/state/store') as typeof import('../src/state/store');
  const account = require('../src/state/account') as typeof import('../src/state/account');
  const { storage } = require('../src/state/storage') as typeof import('../src/state/storage');
  return { ...store, ...account, storage };
}

beforeEach(() => {
  mockDisk.clear();
  mockInvoke.mockReset().mockResolvedValue({ data: { deleted: true }, error: null });
  Object.assign(mockAuth, {
    getUser: jest.fn(async () => ({ data: { user }, error: null })),
    getSession: jest.fn(async () => ({ data: { session: { user } } })),
    signInWithPassword: jest.fn(async () => ({ data: { user }, error: null })),
    signUp: jest.fn(async () => ({ data: { user, session: null }, error: null })),
    updateUser: jest.fn(async () => ({ error: null })),
    resetPasswordForEmail: jest.fn(async () => ({ error: null })),
    signOut: jest.fn(async () => ({})),
  });
});

it('übersetzt Fehler, ohne Offline und Serverfehler zu verwechseln', () => {
  expect([offline, { code: 'x', status: 500 }, { status: 429 }, { code: 'weak_password', status: 422 }, { name: 'AuthSessionMissingError', status: 400 }, null].map(authProblem))
    .toEqual(['signInOffline', 'authFailed', 'tooMany', 'passwordWeak', 'sessionExpired', 'authFailed']);
  expect([passwordProblem('kurz', 'kurz'), passwordProblem('langgenug', 'langgenuG'), passwordProblem('langgenug', 'langgenug')]).toEqual(['passwordShort', 'passwordsDiffer', null]);
});

it('Registrieren schickt die Einwilligung mit und wartet auf die Bestätigung', async () => {
  const app = boot();
  expect(await app.register(' test@example.com ', 'langgenug')).toEqual({ ok: true, mail: true });
  expect(mockAuth.signUp.mock.calls[0][0]).toMatchObject({ email: 'test@example.com', options: { data: consent } });
  expect(app.getState().scope).toBe('guest');
  mockAuth.signUp.mockResolvedValue({ data: { user, session: {} }, error: null });
  expect(await app.register('test@example.com', 'langgenug')).toEqual({ ok: true, needsConsent: false });
  expect(app.getState()).toMatchObject({ scope: 'u1', email: 'test@example.com' });
});

it('Passwort ändern prüft zuerst das alte', async () => {
  const app = boot();
  await app.signIn('test@example.com', 'alt');
  mockAuth.signInWithPassword.mockResolvedValueOnce({ data: {}, error: { code: 'invalid_credentials', status: 400 } });
  expect(await app.changePassword('falsch', 'neuneuneu')).toEqual({ ok: false, message: 'currentPasswordWrong' });
  expect(mockAuth.updateUser).not.toHaveBeenCalled();
  mockAuth.signInWithPassword.mockRejectedValueOnce(new Error('keychain'));
  expect(await app.changePassword('alt', 'neuneuneu')).toEqual({ ok: false, message: 'authFailed' });
  expect(await app.changePassword('alt', 'neuneuneu')).toEqual({ ok: true });
  expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'neuneuneu' });
});

describe('Konto löschen', () => {
  const fill = async () => {
    const app = boot();
    app.storage.saveBody('guest', { height: 180 });
    await app.signIn('test@example.com', 'alt');
    for (const kind of ['library', 'local', 'edits', 'body', 'products', 'hints', 'current', 'sync', 'claude']) mockDisk.set(`${kind}:u1`, mockDisk.get(`${kind}:u1`) ?? '{}');
    mockDisk.set('broken:local:u1', '[');
    app.updatePrefs({ startGoalsChosen: ['guest', 'u1'] });
    return app;
  };
  const left = () => [...mockDisk].filter(([k, v]) => k.includes('u1') || v.includes('u1') || v.includes('example.com'));

  it('entfernt danach alles von diesem Konto und sonst nichts', async () => {
    const app = await fill();
    expect(left().length).toBeGreaterThan(7);
    expect(await app.deleteAccount('alt')).toEqual({ ok: true });
    expect(mockInvoke).toHaveBeenCalledWith('delete-account', { body: { password: 'alt' } });
    expect(left()).toEqual([]);
    expect(app.getState()).toMatchObject({ scope: 'guest', email: null, current: null });
    expect([app.storage.body('guest'), app.getState().prefs.startGoalsChosen]).toEqual([{ height: 180 }, ['guest']]);
    expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('behält alles, wenn der Server ablehnt oder nicht antwortet', async () => {
    const app = await fill();
    const before = [...mockDisk];
    const answer = (error: string) => ({ data: null, error: { context: { json: async () => ({ error }) } } });
    mockInvoke.mockResolvedValueOnce(answer('wrong_password'));
    expect(await app.deleteAccount('falsch')).toEqual({ ok: false, message: 'passwordWrong' });
    mockInvoke.mockResolvedValueOnce(answer('delete_failed'));
    expect(await app.deleteAccount('alt')).toEqual({ ok: false, message: 'deleteFailed' });
    mockInvoke.mockResolvedValueOnce({ data: null, error: { context: new Error('offline') } });
    mockAuth.getUser.mockResolvedValueOnce({ data: {}, error: offline });
    expect(await app.deleteAccount('alt')).toEqual({ ok: false, message: 'deleteUnknown' });
    mockAuth.getSession.mockResolvedValueOnce({ data: { session: { user: { id: 'u2' } } } });
    expect(await app.deleteAccount('alt')).toEqual({ ok: false, message: 'sessionExpired' });
    expect([...mockDisk]).toEqual(before);
    expect(app.getState().scope).toBe('u1');
  });

  it('erkennt ein schon gelöschtes Konto, wenn nur die Antwort verloren ging', async () => {
    const app = await fill();
    mockInvoke.mockResolvedValueOnce({ data: null, error: { context: new Error('offline') } });
    mockAuth.getUser.mockResolvedValueOnce({ data: {}, error: { code: 'user_not_found', status: 403 } });
    expect(await app.deleteAccount('alt')).toEqual({ ok: true });
    expect(left()).toEqual([]);
  });
});
