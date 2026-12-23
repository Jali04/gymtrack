// Programme: was ansteht, und der Weg vom Formular bis ins Konto.
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { emptyLibrary } from '../src/core/exercises';
import { daysOf, formOfProgram, programOf, spread, todaysPlan, unitsOf, type ProgramForm } from '../src/core/program';
import type { Program } from '../src/core/types';
import { fakeDb } from './fake-db';
import { DAY, library, NOW, workout } from './fixtures';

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
async function signedIn(): Promise<App> {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  return app;
}
const lib = (app: App) => app.fullLibrary(app.getState());

const tmpl = (id: string, type = 'training') => ({ id, name: id.toUpperCase(), type, exerciseIds: ['e1'] });
const plan = (program: Partial<Program>, done: string[] = []) => library({
  templates: [tmpl('a'), tmpl('b'), tmpl('c'), tmpl('pause', 'rest')],
  programs: [{ id: 'p', name: 'Plan', schedule: {}, ...program }],
  profile: { ...emptyLibrary().profile, activeProgramId: 'p' },
  // Wie im Konto: neueste zuerst
  workouts: done.map((templateId, i) => workout({ id: `w${i}`, templateId, startTime: NOW - (done.length - i) * DAY })).reverse(),
});

describe('Feste Wochentage', () => {
  const lib = plan({ schedule: { '2': 'a', '3': 'weg', '4': 'pause' } });
  const on = (day: number) => todaysPlan(lib, new Date(2026, 11, day));
  it('kennt Training, Ruhetage und gelöschte Vorlagen', () => {
    expect(on(22)).toMatchObject({ kind: 'template', template: { id: 'a' } });
    expect(on(21).kind).toBe('rest');
    expect(on(24).kind).toBe('rest');
    expect(on(23).kind).toBe('none');
  });
});

it('Für heute geschafft', () => {
  const at = (over: Partial<Program>, templateId: string) => {
    const lib = plan({ schedule: { '1': 'a', '2': 'b', '3': 'a', '4': 'b', '5': 'a', '6': 'a', '0': 'a' }, ...over });
    return todaysPlan({ ...lib, workouts: [workout({ templateId, startTime: new Date(2026, 11, 22, 9).getTime() })] }, new Date(2026, 11, 22, 18));
  };
  expect(at({}, 'b')).toMatchObject({ done: true });
  expect(at({}, 'c')).toMatchObject({ done: false });
  expect(at({ inOrder: true }, 'a')).toMatchObject({ done: true, template: { id: 'b' } });
  expect(at({ inOrder: true }, 'fremd')).toMatchObject({ done: false });
});

describe('Der Reihe nach', () => {
  const next = (units: string[], done: string[]) => {
    const x = todaysPlan(plan({ inOrder: true, schedule: programOf({ name: '', inOrder: true, days: spread(units), active: true }, 'p').schedule }, done));
    return x.kind === 'template' ? x.template.id : x.kind;
  };
  it('beginnt vorn und macht nach dem letzten Training weiter', () => {
    expect(next(['a', 'b', 'c'], [])).toBe('a');
    expect(next(['a', 'b', 'c'], ['a'])).toBe('b');
    expect(next(['a', 'b', 'c'], ['a', 'b', 'c'])).toBe('a');
    expect(next(['a', 'b', 'c'], ['a', 'c'])).toBe('a');
  });
  it('freie Trainings dazwischen ändern nichts', () => {
    expect(next(['a', 'b'], ['a', 'fremd'])).toBe('b');
  });
  it('dieselbe Vorlage mehrmals', () => {
    expect(next(['a', 'b', 'a', 'c'], ['a', 'b'])).toBe('a');
    expect(next(['a', 'b', 'a', 'c'], ['a', 'b', 'a'])).toBe('c');
    // Trainings von vor dem Programm schieben es nicht in die Mitte.
    expect(next(['a', 'b', 'a', 'c'], ['a', 'a'])).toBe('b');
  });
  it('überspringt Gelöschtes und Ruhetage aus der Web-App', () => {
    expect(next(['a', 'weg', 'pause', 'c'], ['a'])).toBe('c');
    expect(next(['weg'], [])).toBe('none');
  });
  it('verteilt auf die Woche, ohne die Reihenfolge zu ändern', () => {
    const all = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    for (let n = 0; n <= 7; n++) expect(unitsOf(spread(all.slice(0, n)))).toEqual(all.slice(0, n));
    expect(spread(['a', 'b', 'c'])).toEqual(['a', null, 'b', null, 'c', null, null]);
  });
});

describe('Speichern', () => {
  const profile = () => mockDb.tables.profiles[0];
  beforeEach(() => {
    mockDisk.clear();
    mockUser = { id: 'anna', user_metadata: { age_confirmed_18: true, consent_health_version: HEALTH_CONSENT_VERSION } };
    mockDb = fakeDb({
      exercises: [],
      templates: ['a', 'b'].map((id) => ({ user_id: 'anna', ...tmpl(id), exercise_ids: [], updated_at: 1 })),
      programs: [{ id: 'p', user_id: 'anna', name: 'Alt', schedule: { '1': 'a', neu: 'x' }, in_order: false, updated_at: 5 }],
      workouts: [],
      profiles: [{ id: 'anna', active_program_id: null, exercise_flags: {}, updated_at: 7 }],
    });
  });
  const fresh: ProgramForm = { name: '', inOrder: true, days: spread([]), active: false };
  const change = (app: App, patch: Partial<ProgramForm>) => {
    const p = lib(app).programs.find((x) => x.id === 'p')!;
    const before = formOfProgram(p, lib(app).profile.activeProgramId === 'p');
    app.programActions.save('p', before, { ...before, ...patch });
  };

  it('neu und aktiv: Das Programm ist vor dem Profil im Konto', async () => {
    const app = await signedIn();
    app.programActions.save(null, fresh, { name: ' Neu ', inOrder: true, days: spread(['a', 'b']), active: true });
    await app.syncNow();
    const row = mockDb.tables.programs.find((x) => x.name === 'Neu')!;
    expect(row).toMatchObject({ in_order: true, schedule: { '1': 'a', '4': 'b' } });
    expect(profile().active_program_id).toBe(row.id);
    expect(mockDb.calls.map((c) => c.table)).toEqual(['programs', 'profiles']);
  });

  it('ändert nur, was geändert wurde, und lässt Unbekanntes stehen', async () => {
    const app = await signedIn();
    change(app, {});
    expect(app.getState().edits).toEqual([]);
    change(app, { inOrder: true });
    mockDb.tables.programs[0].name = 'Im Web umbenannt';
    mockDb.tables.programs[0].updated_at = 6;
    await app.syncNow();
    expect(mockDb.tables.programs[0]).toMatchObject({ name: 'Im Web umbenannt', in_order: true, schedule: { '1': 'a', neu: 'x' } });
  });

  it('zwei Geräte ändern die Reihenfolge: Es gilt eine davon ganz, nichts fehlt oder steht doppelt', async () => {
    Object.assign(mockDb.tables.programs[0], { in_order: true, schedule: { '1': 'a', '4': 'b' } });
    for (const newer of [true, false]) {
      const app = await signedIn();
      change(app, { days: spread(['a', 'b', 'c']) });
      const web = { '1': 'b', '2': 'a', '4': 'c', '5': 'd' };
      Object.assign(mockDb.tables.programs[0], { schedule: web, updated_at: Date.now() + (newer ? 60_000 : -60_000) });
      await app.syncNow();
      expect(mockDb.tables.programs[0].schedule).toEqual(newer ? web : { '1': 'a', '3': 'b', '5': 'c' });
      mockDisk.clear();
      Object.assign(mockDb.tables.programs[0], { schedule: { '1': 'a', '4': 'b' }, updated_at: 5 });
    }
  });

  it('lehnt die Datenbank das Programm ab, wird es im Konto auch nicht aktiv', async () => {
    const app = await signedIn();
    app.programActions.save(null, fresh, { ...fresh, name: 'Neu', active: true });
    app.exerciseActions.setArchived(lib(app).exercises[0].id, true);
    mockDb.hooks.before = (_op, table) => {
      mockDb.hooks.reject = table === 'programs' ? { code: 'PGRST204' } : undefined;
    };
    await app.syncNow();
    expect(app.getState().sync).toBe('failed');
    expect(profile().active_program_id).toBeNull();
    expect(Object.values(profile().exercise_flags)).toMatchObject([{ archived: true }]);
    mockDb.hooks.before = undefined;
    mockDb.hooks.reject = undefined;
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'idle', edits: [] });
    expect(profile().active_program_id).toBeTruthy();
  });

  it('beenden, löschen und ein anderes aktiv lassen', async () => {
    profile().active_program_id = 'p';
    const app = await signedIn();
    change(app, { active: false });
    expect(todaysPlan(lib(app)).kind).toBe('none');
    change(app, { active: true });
    app.programActions.remove('p');
    await app.syncNow();
    expect(mockDb.tables.programs).toEqual([]);
    expect(profile().active_program_id).toBeNull();
  });

  it('kommt ohne Konto mit und bleibt nur aktiv, wenn dort keins läuft', async () => {
    for (const running of [null, 'p']) {
      mockDisk.clear();
      const guest = boot();
      guest.programActions.save(null, fresh, { ...fresh, name: `Gast ${running}`, active: true });
      profile().active_program_id = running;
      await guest.signIn('a', 'b');
      await guest.syncNow();
      guest.adoptGuest();
      await guest.syncNow();
      const row = mockDb.tables.programs.find((x) => x.name === `Gast ${running}`)!;
      expect(profile().active_program_id).toBe(running ?? row.id);
    }
  });

  it('Montag bis Sonntag stehen in der richtigen Reihenfolge', () => {
    expect(daysOf({ id: 'p', name: '', schedule: { '0': 'so', '1': 'mo' } })).toEqual(['mo', null, null, null, null, null, 'so']);
  });
});
