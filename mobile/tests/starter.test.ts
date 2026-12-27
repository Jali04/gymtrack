// Startseite, Vorlagen für den Anfang und Claude-Zugriff.
import { emptyLibrary } from '../src/core/exercises';
import { detectedMuscles } from '../src/core/muscles';
import { STARTERS, starterItems, starterNames } from '../src/core/starter';
import type { Library } from '../src/core/types';

const mockDisk = new Map<string, string>();
const mockAuth: Record<string, any> = {};
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => void mockDisk.set(k, v), remove: (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
jest.mock('../src/lib/supabase', () => ({ supabase: { auth: mockAuth, from: require('./fake-db').fakeDb().client.from } }));

function boot() {
  jest.resetModules();
  return {
    ...(require('../src/state/store') as typeof import('../src/state/store')),
    ...(require('../src/state/account') as typeof import('../src/state/account')),
  };
}
beforeEach(() => mockDisk.clear());

let n = 0;
const items = (lib: Library, lang: 'de' | 'en' = 'de') => starterItems(lib, lang, ['A', 'B'], () => `neu${++n}`);

describe('Vorlagen für den Anfang', () => {
  it('nutzt vorhandene Übungen und legt nur Latzug und Rudern an', () => {
    const { exercises, templates } = items(emptyLibrary());
    expect(exercises.map((x) => x.name)).toEqual(['Latzug', 'Rudern am Kabel']);
    expect(templates.map((x) => x.exerciseIds)).toEqual([['e2', 'e1', exercises[0].id, 'e6'], ['e3', 'e1', exercises[1].id, 'e4']]);
    expect(templates[1].targets).toMatchObject({ e3: { sets: 3, repsMin: 6, repsMax: 8 }, e4: { sets: 2, repsMin: 8, repsMax: 12 } });
    for (const lang of ['de', 'en'] as const) {
      for (const x of items(emptyLibrary(), lang).exercises) expect(detectedMuscles(emptyLibrary(), x)).toMatchObject({ lats: 1 });
    }
  });

  it('findet eigene Übungen am Namen, auch in der anderen Sprache, aber keine archivierten oder anderen Typs', () => {
    const base = emptyLibrary();
    const lib: Library = {
      ...base,
      exercises: [...base.exercises.filter((x) => x.id !== 'e1'), { id: 'x1', name: 'latzug ', category: 'Rücken' }, { id: 'x2', name: 'Bench Press', category: 'Brust' }],
      profile: { ...base.profile, exerciseFlags: { e2: { archived: true }, e6: { type: 'time' } } },
    };
    const { exercises, templates } = items(lib);
    expect(templates[0].exerciseIds.slice(1, 3)).toEqual(['x2', 'x1']);
    expect(exercises.map((x) => x.name)).toEqual(['Kniebeugen', 'Bizeps Curls', 'Rudern am Kabel']);
    expect(starterNames(lib, STARTERS[0].slots, 'de')).toEqual(['Kniebeugen', 'Bench Press', 'latzug ', 'Bizeps Curls']);
  });

  it('A steht auch nach dem Abgleich vor B, und jede Übung nur einmal in der Vorlage', () => {
    let k = 9;
    const base = emptyLibrary();
    const lib = { ...base, exercises: base.exercises.map((x) => (x.id === 'e6' ? { ...x, name: 'Latzug' } : x)) };
    const { templates } = starterItems(lib, 'de', ['A', 'B'], () => `id${k--}`);
    expect(templates[0].id < templates[1].id).toBe(true);
    expect(new Set(templates[0].exerciseIds).size).toBe(4);
  });

  it('ein doppelter Tipp legt sie nur einmal an', () => {
    const app = boot();
    app.addStarters();
    app.addStarters();
    expect(app.fullLibrary(app.getState()).templates).toHaveLength(2);
    expect(app.fullLibrary(app.getState()).exercises).toHaveLength(12);
  });
});

it('die Startseite kommt nur ganz am Anfang', () => {
  let app = boot();
  expect(app.showsWelcome(app.getState())).toBe(true);
  app.updatePrefs({ welcomed: true });
  expect(app.showsWelcome(app.getState())).toBe(false);
  mockDisk.clear();
  // Wer von einer älteren App-Version kommt, hat schon etwas eingetragen. Löscht er es, kommt sie trotzdem nicht.
  boot().addStarters();
  app = boot();
  app.getState().edits.forEach((e) => app.deleteItem(e.table as 'templates', e.id));
  expect(app.getState().edits).toEqual([]);
  expect(app.showsWelcome(app.getState())).toBe(false);
  // Nach dem Abmelden geht es ohne Konto weiter.
  mockDisk.clear();
  app = boot();
  app.switchScope('u1');
  app.switchScope('guest');
  expect(app.showsWelcome(app.getState())).toBe(false);
});

it('ausgeblendete Hinweise kommen nach der Frist wieder und sammeln sich nicht an', () => {
  const app = boot();
  app.hideHint('deload', 100, 50);
  app.hideHint('stuck:e1', 300, 200);
  expect(app.getState().hints).toEqual({ 'stuck:e1': 300 });
  // Je Konto, und mit dem Konto verschwinden sie.
  app.switchScope('u1');
  expect(app.getState().hints).toEqual({});
  app.hideHint('stuck:e1', 300, 200);
  app.forgetScope('u1');
  expect(app.getState().hints).toEqual({ 'stuck:e1': 300 });
  expect(mockDisk.has('hints:u1')).toBe(false);
});

describe('Claude', () => {
  const grant = { client: { id: 'c1', name: 'Claude' }, scopes: [], granted_at: '2026-12-01T10:00:00Z' };
  const signedIn = () => {
    const app = boot();
    app.switchScope('u1');
    return app;
  };

  it('zeigt und trennt verbundene Apps', async () => {
    const app = signedIn();
    mockAuth.oauth = { listGrants: jest.fn(async () => ({ data: [grant], error: null })), revokeGrant: jest.fn(async () => ({ data: {}, error: null })) };
    expect(await app.claudeAccess()).toEqual([{ id: 'c1', name: 'Claude', since: '2026-12-01T10:00:00Z' }]);
    expect(await app.disconnectApp('c1')).toBe(true);
    expect(mockAuth.oauth.revokeGrant).toHaveBeenCalledWith({ clientId: 'c1' });
  });

  it('hält eine Störung nicht für „nicht verbunden“', async () => {
    const app = signedIn();
    mockAuth.oauth = { listGrants: jest.fn(async () => ({ data: null, error: { status: 500 } })), revokeGrant: jest.fn(async () => { throw new Error('offline'); }) };
    expect(await app.claudeAccess()).toBeNull();
    mockAuth.oauth.listGrants.mockRejectedValue(new Error('offline'));
    expect(await app.claudeAccess()).toBeNull();
    expect(await app.disconnectApp('c1')).toBe(false);
  });

  it('merkt sich je Konto, ob Claude zuletzt verbunden war, bis zum Trennen oder Abmelden', async () => {
    const app = signedIn();
    const listGrants = jest.fn(async (): Promise<unknown> => ({ data: [grant], error: null }));
    mockAuth.oauth = { listGrants, revokeGrant: jest.fn(async () => ({ data: {}, error: null })) };
    const known = () => ['u1', 'u2', 'guest'].map((scope) => mockDisk.get(`claude:${scope}`) === 'true');
    await app.claudeAccess();
    expect(known()).toEqual([true, false, false]);
    listGrants.mockRejectedValueOnce(new Error('offline'));
    await app.claudeAccess();
    expect(known()).toEqual([true, false, false]);
    mockAuth.oauth.revokeGrant.mockRejectedValueOnce(new Error('offline'));
    expect(await app.disconnectApp('c1')).toBe(false);
    expect(known()).toEqual([true, false, false]);
    // Eine Antwort von vor dem Trennen macht es nicht rückgängig.
    let answer = (_: unknown) => {};
    listGrants.mockImplementationOnce(() => new Promise((done) => { answer = done; })).mockResolvedValueOnce({ data: [], error: null });
    const early = app.claudeAccess();
    await app.disconnectApp('c1');
    answer({ data: [grant], error: null });
    expect(await early).toEqual([]);
    expect(known()).toEqual([false, false, false]);
    await app.claudeAccess();
    mockAuth.signOut = jest.fn(async () => ({}));
    await app.signOut();
    expect(known()).toEqual([false, false, false]);
    expect(mockDisk.has('claude:u1')).toBe(false);
  });

  it('verwirft die Antwort, wenn inzwischen ein anderes Konto offen ist', async () => {
    const app = signedIn();
    mockAuth.oauth = { listGrants: jest.fn(async () => { app.switchScope('u2'); return { data: [grant], error: null }; }) };
    expect(await app.claudeAccess()).toBeNull();
    expect([...mockDisk.keys()].filter((k) => k.startsWith('claude:'))).toEqual([]);
  });
});
