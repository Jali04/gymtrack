// Vorlagen von der Bearbeitung bis ins Konto, mit echtem Speicher-Code.
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { moreWeightHint } from '../src/core/effort';
import { stepTarget, targetOf } from '../src/core/targets';
import type { Template } from '../src/core/types';
import { adoptTemplate, preparedSets, workoutFromTemplate } from '../src/core/workout';
import { fakeDb } from './fake-db';
import { library, strength, workout } from './fixtures';

const mockDisk = new Map<string, string>();
let mockDb = fakeDb();
let mockUser: any;
jest.mock('../src/lib/kv', () => ({
  kv: {
    get: (k: string) => mockDisk.get(k) ?? null,
    set: (k: string, v: string) => void mockDisk.set(k, v),
    remove: (k: string) => void mockDisk.delete(k),
  },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
jest.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => mockDb.client.from(table),
    auth: {
      getUser: async () => ({ data: { user: mockUser }, error: null }),
      signInWithPassword: async () => ({ data: { user: mockUser }, error: null }),
      signOut: async () => ({}),
    },
  },
}));

type App = typeof import('../src/state/store') & typeof import('../src/state/account');
function boot(): App {
  let app!: App;
  jest.isolateModules(() => {
    app = { ...require('../src/state/store'), ...require('../src/state/account') };
  });
  return app;
}
const names = (app: App) => app.fullLibrary(app.getState()).templates.map((x) => x.name);
const create = (app: App, name: string, exerciseIds = ['e1']) => {
  app.draftActions.open();
  app.draftActions.edit({ name, exerciseIds });
  app.draftActions.save();
};

beforeEach(() => {
  mockDisk.clear();
  mockUser = { id: 'anna', user_metadata: { age_confirmed_18: true, consent_health_version: HEALTH_CONSENT_VERSION } };
  mockDb = fakeDb({
    profiles: [{ id: 'anna' }],
    exercises: [{ id: 'x1', user_id: 'anna', name: 'Bankdrücken', category: 'Brust' }],
    templates: [{ id: 't', user_id: 'anna', name: 'Push', type: 'training', exercise_ids: ['x1'], domain: 'gym', updated_at: 100 }],
  });
});

it('ändern, neu starten, abgleichen', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  app.draftActions.open('t');
  expect(app.draftActions.changed()).toBe(false);
  app.draftActions.setTarget('x1', { sets: 3, repsMin: 8, repsMax: 12 });
  app.draftActions.edit({ name: ' Drücken ' });
  app.draftActions.save();
  const again = boot();
  expect(names(again)).toEqual(['Drücken']);
  await again.syncNow();
  expect(again.getState()).toMatchObject({ edits: [], sync: 'idle' });
  expect(mockDb.tables.templates).toMatchObject([{ name: 'Drücken', targets: { x1: { sets: 3, repsMin: 8, repsMax: 12 } } }]);
});

it('ohne Änderung wird nichts geschrieben', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  app.draftActions.open('t');
  app.draftActions.save();
  await app.syncNow();
  expect(mockDb.calls).toEqual([]);
});

it('lehnt die Datenbank etwas ab, bleibt es liegen und sichtbar', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  create(app, 'Neu', ['x1']);
  mockDb.hooks.reject = { code: 'PGRST204' };
  await app.syncNow();
  expect(app.getState()).toMatchObject({ sync: 'failed', edits: [{ item: { name: 'Neu' } }] });
  expect(names(app)).toEqual(['Push', 'Neu']);
  mockDb.hooks.reject = undefined;
  await app.syncNow();
  expect(app.getState()).toMatchObject({ sync: 'idle', edits: [] });
});

it('Änderungen überstehen das Abmelden und landen nie in einem anderen Konto', async () => {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  create(app, 'Annas', ['x1']);
  await app.signOut();
  expect(names(app)).toEqual([]);
  mockUser = { ...mockUser, id: 'ben' };
  mockDb.tables.profiles.push({ id: 'ben' });
  await app.signIn('c', 'd');
  await app.syncNow();
  expect(names(app)).toEqual([]);
  mockUser = { ...mockUser, id: 'anna' };
  await app.signIn('a', 'b');
  await app.syncNow();
  expect(app.getState().edits).toEqual([]);
  expect(mockDb.tables.templates.map((r) => [r.user_id, r.name])).toEqual([['anna', 'Push'], ['anna', 'Annas']]);
});

it('ohne Konto angelegt und später übernommen', async () => {
  const app = boot();
  create(app, 'Gast', ['e1', 'e2']);
  create(app, 'Weg');
  app.deleteItem('templates', app.getState().edits[1].id);
  expect(app.getState().edits).toHaveLength(1);
  await app.signIn('a', 'b');
  await app.syncNow();
  expect(app.getState().guestWaiting).toBe(1);
  app.adoptGuestWorkouts();
  await app.syncNow();
  expect(mockDb.tables.templates[1]).toMatchObject({ name: 'Gast', user_id: 'anna', exercise_ids: ['x1'] });
  expect(mockDisk.has('edits:guest')).toBe(false);
});

describe('Zielwerte', () => {
  const tmpl = (targets: any, exerciseIds = ['e1']): Template => ({ id: 't', name: 'T', type: 'training', exerciseIds, targets });

  it('werden vorsichtig gelesen', () => {
    expect(targetOf(tmpl({ e1: { sets: '3', repsMin: 12, repsMax: 8 } }), 'e1')).toEqual({ sets: 3, repsMin: 8, repsMax: 12 });
    expect(targetOf(tmpl({ e1: { repsMax: 5 } }), 'e1')).toEqual({ repsMin: 5, repsMax: 5 });
    for (const bad of [null, {}, { e1: null }, { e1: 'x' }, { e1: { sets: -1 } }]) expect(targetOf(tmpl(bad), 'e1')).toBeNull();
  });
  it('bleiben beim Einstellen stimmig', () => {
    expect(stepTarget({ repsMin: 8, repsMax: 8 }, 'repsMin', 1)).toEqual({ repsMin: 9, repsMax: 9 });
    expect(stepTarget({ repsMin: 8, repsMax: 8 }, 'repsMax', -1)).toEqual({ repsMin: 7, repsMax: 7 });
    expect(stepTarget({ sets: 1 }, 'sets', -1)).toBeNull();
    expect(stepTarget({ sets: 3, repsMin: 1, repsMax: 5 }, 'repsMin', -1)).toEqual({ sets: 3 });
  });
  it('geben die Zahl der Sätze vor', () => {
    const lib = library({ templates: [tmpl({ e1: { sets: 3 } })] });
    expect(preparedSets(lib, workoutFromTemplate(lib, lib.templates[0]), { exId: 'e1', sets: [] })).toHaveLength(3);
  });
  it('erreicht: mehr Gewicht, sonst nicht', () => {
    const hint = (...reps: number[]) => {
      const lib = library({
        templates: [tmpl({ e1: { sets: 3, repsMin: 8, repsMax: 12 } })],
        workouts: [workout({ daysAgo: 3, exercises: [{ exId: 'e1', sets: reps.map((n) => strength(80, n)) }] })],
      });
      return moreWeightHint(lib, workout({ templateId: 't' }), { exId: 'e1', sets: [] }, 'kg');
    };
    expect(hint(12, 12, 12)).toEqual({ weightKg: 82.5, reached: true });
    expect(hint(12, 12, 11)).toBeNull();
    expect(hint(12, 12)).toBeNull();
  });
  it('kommen beim Übernehmen ins Konto zur richtigen Übung', () => {
    const account = library({ exercises: [{ id: 'x1', name: 'Bankdrücken', category: '' }] });
    expect(adoptTemplate(tmpl({ e1: { sets: 3 }, e2: { sets: 5 } }, ['e1', 'e2']), account)).toMatchObject({ exerciseIds: ['x1'], targets: { x1: { sets: 3 } } });
  });
});
