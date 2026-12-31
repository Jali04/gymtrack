// Übungen vom Formular bis ins Konto, mit echtem Speicher-Code.
import { HEALTH_CONSENT_VERSION } from '../src/core/consent';
import { editedExercise, formOf, newForm, withMachine, withName, withType, type ExerciseForm } from '../src/core/exercise-edit';
import { exerciseDomain, exerciseType, findExercise, findExercises, isUnilateral, usesBarbell, usesPlates } from '../src/core/exercises';
import { cycleMuscle, cycleSingle, detectedMuscles, singleMuscles } from '../src/core/muscles';
import { regionsIn } from '../src/core/regions';
import { readShared, sharedItems, templateCode } from '../src/core/share';
import type { Workout } from '../src/core/types';
import { moreWeightHint } from '../src/core/effort';
import { finishWorkout, summarize } from '../src/core/workout';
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
async function signedIn(): Promise<App> {
  const app = boot();
  await app.signIn('a', 'b');
  await app.syncNow();
  return app;
}
const lib = (app: App) => app.fullLibrary(app.getState());
const byName = (app: App, name: string) => lib(app).exercises.find((x) => x.name === name)!;
const add = (app: App, patch: Partial<ExerciseForm>) => app.exerciseActions.save(null, newForm(), { ...newForm(), ...patch });
function change(app: App, id: string, patch: Partial<ExerciseForm>) {
  const before = formOf(lib(app), findExercise(lib(app), id)!);
  return app.exerciseActions.save(id, before, { ...before, ...patch });
}
const template = (app: App, exerciseIds: string[]) => {
  app.draftActions.open();
  app.draftActions.edit({ name: 'T', exerciseIds, targets: Object.fromEntries(exerciseIds.map((id) => [id, { sets: 3 }])) });
  app.draftActions.save();
};
const start = (app: App, exId: string) =>
  app.workoutActions.start({ id: `w-${exId}`, date: 1, startTime: Date.now(), exercises: [{ exId, sets: [] }] } as Workout);
const train = (app: App, exId: string) => {
  start(app, exId);
  app.workoutActions.completeSet(0, 0, strength(80, 8));
  app.workoutActions.finish(true);
};
const profile = () => mockDb.tables.profiles[0];

beforeEach(() => {
  mockDisk.clear();
  mockUser = { id: 'anna', user_metadata: { age_confirmed_18: true, consent_health_version: HEALTH_CONSENT_VERSION } };
  mockDb = fakeDb({
    profiles: [{
      id: 'anna', updated_at: 100, active_program_id: 'p', settings: { unit: 'kg', kcalGoal: 2500 }, week_status: { mode: 'normal', lastPause: {} },
      custom_categories: { Eigene: 'time' }, exercise_flags: { x1: { bodyweight: true, neu: 1 }, fremd: { archived: true } },
    }],
    exercises: [
      { id: 'x1', user_id: 'anna', name: 'Bankdrücken', category: 'Brust', notes: null, domain: 'gym', updated_at: 100 },
      { id: 'x2', user_id: 'anna', name: 'Seilspringen', category: 'Eigene', notes: null, domain: 'gym', updated_at: 100 },
    ],
  });
});

describe('Abgleich', () => {
  it('neue Übung: Zeile und Profilfeld, sonst bleibt alles, wie es war', async () => {
    const app = await signedIn();
    const before = structuredClone(profile());
    const id = add(app, { name: ' Plank ', type: 'isometric' });
    expect(app.pendingEdits(app.getState())).toBe(1);
    await app.syncNow();
    expect(app.getState()).toMatchObject({ edits: [], sync: 'idle' });
    expect(mockDb.tables.exercises[2]).toMatchObject({ id, user_id: 'anna', name: 'Plank', category: '', domain: 'gym', notes: null });
    expect(profile()).toEqual({
      ...before, updated_at: expect.any(Number), exercise_flags: { ...before.exercise_flags, [id]: { type: 'isometric', domain: 'gym' } },
    });
    const written = mockDb.calls.filter((c) => c.table === 'profiles');
    expect(written.map((c) => [c.op, Object.keys(c.values).sort()])).toEqual([['update', ['exercise_flags', 'updated_at']]]);
  });

  it('ohne Änderung wird nichts geschrieben, nur der Name ändert nur die Übung', async () => {
    const app = await signedIn();
    change(app, 'x1', {});
    expect(app.getState().edits).toEqual([]);
    change(app, 'x1', { name: 'Bank' });
    expect(app.getState().edits.map((e) => e.table)).toEqual(['exercises']);
    await app.syncNow();
    expect(mockDb.calls).toEqual([{ table: 'exercises', op: 'update', values: { name: 'Bank', updated_at: expect.any(Number) } }]);
  });

  it('dauerhafte Notiz aus dem Training ändert nur die Notiz der Übung', async () => {
    const app = await signedIn();
    app.exerciseActions.setNotes('x1', ' Sitzhöhe 4 ');
    app.exerciseActions.setNotes('gibt es nicht', 'x');
    expect(app.getState().edits.map((e) => e.table)).toEqual(['exercises']);
    await app.syncNow();
    expect(mockDb.calls).toEqual([{ table: 'exercises', op: 'update', values: { notes: 'Sitzhöhe 4', updated_at: expect.any(Number) } }]);
    app.exerciseActions.setNotes('x1', 'Sitzhöhe 4');
    expect(app.getState().edits).toEqual([]);
  });

  it('Wiedereinstieg beenden schreibt nur week_status, ein inzwischen neuer Plan von Claude bleibt', async () => {
    const plan = { status: 'active', startedAt: Date.now() - 60_000, sessions: 2, plan: { x1: {} }, neu: 1 };
    const other = { mode: 'normal', lastPause: {}, fremd: { a: 1 } };
    profile().week_status = { ...other, comeback: plan };
    const app = await signedIn();
    const before = structuredClone(profile());
    app.stopComeback(plan.startedAt);
    await app.syncNow();
    expect(mockDb.calls.map((c) => [c.table, c.op, Object.keys(c.values).sort()])).toEqual([['profiles', 'update', ['updated_at', 'week_status']]]);
    expect(profile()).toEqual({
      ...before, updated_at: expect.any(Number),
      week_status: { ...other, comeback: { ...plan, status: 'done', endedAt: expect.any(Number), duringPause: false } },
    });
    const fresh = { ...plan, startedAt: Date.now() + 1000 };
    Object.assign(profile(), { week_status: { ...other, comeback: plan }, updated_at: Date.now() + 10_000 });
    await app.syncNow();
    app.stopComeback(plan.startedAt);
    expect(app.getState().edits).toHaveLength(1);
    mockDb.hooks.before = () => {
      mockDb.hooks.before = undefined;
      Object.assign(profile(), { week_status: { ...other, comeback: fresh }, updated_at: Date.now() + 20_000 });
    };
    await app.syncNow();
    expect(profile().week_status).toEqual({ ...other, comeback: fresh });
  });

  it('Profil: Änderungen aus der Web-App bleiben, auch an derselben Übung', async () => {
    const app = await signedIn();
    app.exerciseActions.setArchived('x1', true);
    mockDb.hooks.before = () => {
      mockDb.hooks.before = undefined;
      Object.assign(profile(), {
        active_program_id: 'q', updated_at: 5_000, exercise_flags: { x1: { bodyweight: true, neu: 2 }, x2: { type: 'cardio' } },
      });
    };
    await app.syncNow();
    expect(profile()).toMatchObject({ active_program_id: 'q', exercise_flags: { x1: { bodyweight: true, neu: 2, archived: true }, x2: { type: 'cardio' } } });
    expect(profile().exercise_flags).not.toHaveProperty('fremd');
    expect(app.getState().library.profile.exerciseFlags).toEqual(profile().exercise_flags);
  });

  it('zurückgeholt und in der Web-App inzwischen anderes geändert', async () => {
    profile().exercise_flags.x1.archived = true;
    const app = await signedIn();
    app.exerciseActions.setArchived('x1', false);
    profile().exercise_flags.x2 = { archived: true };
    profile().updated_at = 9_000;
    await app.syncNow();
    expect(profile().exercise_flags).toEqual({ x1: { bodyweight: true, neu: 1 }, x2: { archived: true }, fremd: { archived: true } });
  });

  it('fehlende Antwort: beim nächsten Mal steht alles einmal da', async () => {
    const app = await signedIn();
    const id = add(app, { name: 'Neu' });
    mockDb.hooks.loseAnswer = true;
    await app.syncNow();
    expect(app.getState().sync).toBe('failed');
    app.exerciseActions.setArchived(id, true);
    await app.syncNow();
    expect(mockDb.tables.exercises.filter((x) => x.name === 'Neu')).toHaveLength(1);
    expect(profile().exercise_flags[id]).toMatchObject({ archived: true });
    app.exerciseActions.setArchived(id, false);
    await app.syncNow();
    expect(profile().exercise_flags[id]).not.toHaveProperty('archived');
  });

  it('Zurückholen gilt auch, wenn die Antwort fehlte und die Web-App danach das Profil anfasst', async () => {
    const app = await signedIn();
    app.exerciseActions.setArchived('x1', true);
    mockDb.hooks.loseAnswer = true;
    await app.syncNow();
    app.exerciseActions.setArchived('x1', false);
    Object.assign(profile(), { current_workout: { id: 'w' }, updated_at: Date.now() + 60_000 });
    await app.syncNow();
    expect(profile().exercise_flags.x1).toEqual({ bodyweight: true, neu: 1 });
  });

  it('der Typ ist vor der Übung im Konto', async () => {
    const app = await signedIn();
    add(app, { name: 'Plank', type: 'isometric' });
    await app.syncNow();
    expect(mockDb.calls.map((c) => c.table)).toEqual(['profiles', 'exercises']);
  });

  it('abgelaufene Sitzung verwirft nichts', async () => {
    const app = await signedIn();
    app.exerciseActions.setArchived('x1', true);
    const rows = mockDb.tables.profiles;
    mockDb.tables.profiles = [];
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'expired', edits: [{ table: 'profiles' }] });
    mockDb.tables.profiles = rows;
    await app.syncNow();
    expect(profile().exercise_flags.x1.archived).toBe(true);
  });

  it('neues Konto: Die Startliste kommt mit, dort Gelöschtes nicht zurück', async () => {
    mockDb.tables.exercises = [];
    const app = await signedIn();
    add(app, { name: 'Neu' });
    change(app, 'e1', { name: 'Flachbank' });
    app.exerciseActions.remove('e5');
    await app.syncNow();
    const names = mockDb.tables.exercises.map((x) => x.name);
    expect(names).toHaveLength(10);
    expect(names).toEqual(expect.arrayContaining(['Neu', 'Flachbank', 'Laufen']));
    expect(names).not.toContain('Klimmzüge');
    expect(mockDb.tables.exercises.find((x) => x.id === 'e10')).toMatchObject({ domain: 'mobility' });
    expect(lib(app).exercises.map((x) => x.name).sort()).toEqual([...names].sort());
    add(app, { name: 'Noch eine' });
    await app.syncNow();
    expect(mockDb.tables.exercises).toHaveLength(11);
  });
});

describe('Typ ändern', () => {
  it('noch nicht im Konto: dieselbe Übung, laufendes Training und Vorlagen passen sich an', async () => {
    const app = await signedIn();
    const id = add(app, { name: 'Neu' });
    template(app, [id]);
    start(app, id);
    expect(app.getState().current!.exercises[0].sets[0]).toHaveProperty('reps');
    expect(change(app, id, { type: 'isometric' })).toBe(id);
    expect(app.getState().current!.exercises[0].sets[0]).toHaveProperty('secs');
    expect(lib(app).templates[0]).toMatchObject({ exerciseIds: [id], targets: null });
  });

  it('im Konto, hier nie trainiert: Die alte kommt ins Archiv, auch wenn die Web-App sie gerade ändert', async () => {
    const app = await signedIn();
    start(app, 'x1');
    const id = change(app, 'x1', { type: 'isometric' });
    expect(app.getState().current!.exercises[0]).toMatchObject({ exId: id });
    Object.assign(mockDb.tables.exercises.find((x) => x.id === 'x1')!, { notes: 'Web', updated_at: Date.now() + 60_000 });
    await app.syncNow();
    expect(mockDb.tables.exercises.find((x) => x.id === 'x1')).toMatchObject({ notes: 'Web' });
    expect(findExercises(lib(app), '').map((x) => x.id).sort()).toEqual([id, 'x2'].sort());
  });

  it.each([{ weight: 60 }, { holdAt: 5 }])('Angefangenes bleibt bei der alten Übung: %p', async (patch) => {
    const app = await signedIn();
    const id = add(app, { name: 'Neu' });
    start(app, id);
    app.workoutActions.updateSet(0, 0, patch);
    expect(change(app, id, { type: 'cardio' })).not.toBe(id);
    expect(app.getState().current!.exercises[0]).toMatchObject({ exId: id });
    app.exerciseActions.remove(id);
    expect(lib(app).exercises.map((x) => x.id)).toContain(id);
  });

  it('Lehnt die Datenbank die Frage nach Trainings ab, bleibt nur dieses Löschen liegen', async () => {
    const app = await signedIn();
    app.exerciseActions.remove('x2');
    change(app, 'x1', { name: 'Neu' });
    mockDb.hooks.failContains = { code: '57014' };
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'failed', edits: [{ id: 'x2' }] });
    expect(mockDb.tables.exercises.map((x) => x.name)).toContain('Neu');
    mockDb.hooks.failContains = null;
    await app.syncNow();
    expect(app.getState().edits).toEqual([]);
    expect(mockDb.tables.exercises.map((x) => x.id)).toEqual(['x1']);
  });

  it('inzwischen auf einem anderen Gerät trainiert: Die alte bleibt im Archiv', async () => {
    const app = await signedIn();
    const id = change(app, 'x1', { type: 'time' });
    mockDb.tables.workouts = [{ id: 'w', user_id: 'anna', start_time: 1, date: 1, exercises: [{ exId: 'x1', sets: [{ weight: 80, reps: 8 }] }] }];
    app.exerciseActions.remove('x2');
    profile().current_workout = { exercises: [{ exId: 'x2', sets: [] }] };
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'idle', edits: [] });
    expect(mockDb.tables.exercises.map((x) => x.id).sort()).toEqual([id, 'x1', 'x2'].sort());
    expect(profile().exercise_flags).toMatchObject({ x1: { archived: true, bodyweight: true }, x2: { archived: true }, [id]: { type: 'time' } });
    expect(findExercises(lib(app), '').map((x) => x.id)).toEqual([id]);
  });

  it('schon trainiert: neue Übung, die alte bleibt mit Verlauf im Archiv', async () => {
    const app = await signedIn();
    template(app, ['x1', 'x2']);
    train(app, 'x1');
    const id = change(app, 'x1', { type: 'time', name: 'Bank auf Zeit' });
    expect(id).not.toBe('x1');
    const l = lib(app);
    expect(l.profile.exerciseFlags.x1).toEqual({ bodyweight: true, neu: 1, archived: true });
    expect(findExercise(l, 'x1')!.name).toBe('Bankdrücken');
    expect(exerciseType(l, findExercise(l, id))).toBe('time');
    expect(l.templates[0]).toMatchObject({ exerciseIds: [id, 'x2'], targets: { x2: { sets: 3 } } });
    expect(l.workouts[0].exercises[0].exId).toBe('x1');
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'idle', edits: [] });
    expect(profile().exercise_flags[id]).toMatchObject({ type: 'time' });
  });

  it('Sätze im laufenden Training zählen als trainiert', async () => {
    const app = await signedIn();
    start(app, 'x1');
    app.workoutActions.completeSet(0, 0, strength(80, 8));
    expect(change(app, 'x1', { type: 'time' })).not.toBe('x1');
    expect(app.getState().current!.exercises[0]).toMatchObject({ exId: 'x1', sets: [{ weight: 80 }] });
    app.exerciseActions.remove('x1');
    expect(byName(app, 'Bankdrücken')).toBeTruthy();
  });
});

it('löschen geht nur untrainiert und räumt Vorlagen und laufendes Training auf', async () => {
  const app = await signedIn();
  template(app, ['x1', 'x2']);
  train(app, 'x1');
  start(app, 'x2');
  app.exerciseActions.remove('x1');
  app.exerciseActions.remove('x2');
  expect(lib(app).exercises.map((x) => x.id)).toEqual(['x1']);
  expect(lib(app).templates[0]).toMatchObject({ exerciseIds: ['x1'], targets: { x1: { sets: 3 } } });
  expect(app.getState().current!.exercises).toEqual([]);
  await app.syncNow();
  expect(mockDb.tables.exercises.map((x) => x.id)).toEqual(['x1']);
});

it('Archiviertes fehlt in der Auswahl und steht in der Liste', async () => {
  const app = await signedIn();
  app.exerciseActions.setArchived('x1', true);
  expect(findExercises(lib(app), '').map((x) => x.id)).toEqual(['x2']);
  expect(findExercises(lib(app), '', 'all', true).map((x) => x.id)).toEqual(['x1']);
});

describe('Kategorie für ältere Web-Versionen', () => {
  const base = () => library({ exercises: [{ id: 'a', name: 'Etwas', category: 'Beine' }, { id: 'b', name: 'Rad', category: 'Dehnen' }] });
  const edit = (id: string, patch: Partial<ExerciseForm>) => {
    const l = base();
    const old = findExercise(l, id)!;
    const before = formOf(l, old);
    return editedExercise(l, old, id, before, { ...before, ...patch });
  };
  it('bleibt, solange sie passt', () => {
    expect(edit('a', { type: 'isometric' })).toMatchObject({ exercise: { category: 'Beine' }, flags: { type: 'isometric', domain: 'gym' } });
    expect(edit('b', { name: 'Neu' })).toEqual({ exercise: { id: 'b', name: 'Neu', category: 'Dehnen', notes: null, domain: 'mobility' }, flags: {} });
  });
  it('wechselt mit dem Bereich und hält die Muskeln fest, die an ihr hingen', () => {
    expect(edit('a', { domain: 'mobility' })).toMatchObject({
      exercise: { category: 'Mobility', domain: 'mobility' }, flags: { domain: 'mobility', muscles: { quads: 1, glutes: 0.5 } },
    });
  });
  it('speichert die angezeigten Muskeln, nicht die zum alten Namen', () => {
    expect(edit('a', { name: 'Rudern', domain: 'mobility' }).flags).not.toHaveProperty('muscles');
    expect(edit('b', { ...withType(newForm(), 'cardio', newForm()), name: 'Wadenheben', type: 'strength', domain: 'gym' }).flags).toEqual({ type: 'strength', domain: 'gym' });
  });
  it('ein kurz angetippter Typ verschiebt den Bereich nicht', () => {
    const go = (type: ExerciseForm['type'], domain: ExerciseForm['domain'], ...types: ExerciseForm['type'][]) => {
      const before = { ...newForm(), type, domain };
      return types.reduce((form, x) => withType(form, x, before), before as ExerciseForm).domain;
    };
    expect(go('isometric', 'gym', 'stretch', 'isometric')).toBe('gym');
    expect(go('isometric', 'mobility', 'cardio', 'isometric')).toBe('mobility');
    expect(go('strength', 'mobility', 'isometric', 'strength')).toBe('mobility');
    expect(go('stretch', 'mobility', 'strength')).toBe('gym');
    expect(withType(newForm(), 'isometric', newForm(), 'mobility').domain).toBe('mobility');
  });
  it('Körpergewicht am Namen steht auch für die Web-App dabei', () => {
    expect(edit('b', { ...newForm('Klimmzüge eng') }).flags).toMatchObject({ bodyweight: true });
    const pullUps = withName(newForm(), 'Klimmzüge', newForm());
    expect(withName({ ...pullUps, bodyweight: true }, 'Latzug', newForm()).bodyweight).toBe(false);
    const machine = edit('b', { ...withName(newForm(), 'Dip Maschine', newForm()), bodyweight: false });
    expect(machine.flags).toMatchObject({ bodyweight: false });
    const flagged = { ...newForm('Klimmzüge'), bodyweight: true };
    expect(withName(withName(flagged, 'Klimm', flagged), 'Klimmzüge', flagged).bodyweight).toBe(true);
    expect(withName({ ...newForm('Rudern am'), bodyweight: true }, 'Rudern am Seil', newForm('Rudern am')).bodyweight).toBe(true);
    expect(edit('b', { ...newForm('Rudern') }).flags).not.toHaveProperty('bodyweight');
  });
  it('Cardio ist nie Mobility, Dehnen immer', () => {
    expect(edit('b', { type: 'cardio' })).toMatchObject({ exercise: { category: 'Cardio' }, flags: { type: 'cardio', domain: 'gym' } });
    const { exercise, flags } = editedExercise(base(), undefined, 'n', newForm(), { ...newForm('X'), type: 'stretch', domain: 'gym' });
    const l = { ...base(), exercises: [exercise] };
    expect(exerciseDomain({ ...l, profile: { ...l.profile, exerciseFlags: { n: flags } } }, exercise)).toBe('mobility');
    expect(exercise.category).toBe('Dehnen');
  });
});

describe('Muskeln', () => {
  it('Tippen wechselt zwischen Haupt-, Nebenmuskel und aus, Einzelmuskeln anderer Gruppen bleiben', () => {
    const l = library();
    const one = cycleMuscle(l, { m_brachialis: 0.5, m_soleus: 1 }, 'chest');
    expect(one).toEqual({ m_brachialis: 0.5, m_soleus: 1, chest: 1 });
    expect(cycleMuscle(l, one, 'chest')).toMatchObject({ chest: 0.5 });
    expect(cycleMuscle(l, one, 'calves')).toEqual({ m_brachialis: 0.5, chest: 1, m_soleus: 0.5 });
    expect(cycleMuscle(l, one, 'biceps')).toEqual({ m_soleus: 1, chest: 1 });
  });
  it('ein Einzelmuskel ersetzt seine Gruppe mit demselben Anteil und gibt sie am Ende zurück', () => {
    const l = library();
    const upper = cycleSingle(l, { chest: 0.5, triceps: 1 }, 'm_pec_upper');
    expect(upper).toEqual({ m_pec_upper: 0.5, triceps: 1 });
    expect(cycleSingle(l, upper, 'm_pec_upper', 0.5)).toEqual({ chest: 0.5, triceps: 1 });
    // Einmal durchgetippt: Der Hauptmuskel bleibt einer.
    const tap = (m: Record<string, number>) => cycleSingle(l, m, 'm_pec_upper', 1);
    expect(tap(tap(tap({ chest: 1 })))).toEqual({ chest: 1 });
    expect(cycleSingle(l, upper, 'weg')).toBe(upper);
  });
  it('verschiedene Anteile in einer Gruppe lassen sich wieder herstellen', () => {
    const l = library();
    const mixed = { m_pec_upper: 1, m_pec_lower: 0.5 };
    const off = cycleSingle(l, cycleSingle(l, mixed, 'm_pec_upper'), 'm_pec_upper');
    expect(off).toEqual({ m_pec_lower: 0.5 });
    expect(cycleSingle(l, off, 'm_pec_upper')).toEqual(mixed);
    const both = cycleMuscle(l, mixed, 'chest');
    expect(both).toEqual({ m_pec_upper: 0.5, m_pec_lower: 0.5 });
    expect(cycleMuscle(l, both, 'chest')).toEqual({});
  });
  it('eigene Muskeln aus der Web-App stehen bei ihrer Gruppe, Kaputtes nicht', () => {
    const l = library();
    l.profile.settings = { ...l.profile.settings, customMuscles: [{ id: 'c_1', name: 'Hals', group: 'upper_back' }, { id: 'c_2', group: 'upper_back' }, null as any, { id: 'c_3', name: 'X', group: 'weg' }] };
    const own = (group: string) => singleMuscles(l, group).filter((m) => m.id.startsWith('c_'));
    expect(own('upper_back')).toEqual([{ id: 'c_1', de: 'Hals', en: 'Hals' }]);
    expect(own('chest')).toEqual([]);
    expect(cycleSingle(l, { upper_back: 1 }, 'c_1')).toEqual({ c_1: 1 });
  });
  it('Regionen: nur was es im Bereich gibt, Archiviertes nur auf Wunsch', () => {
    const l = library();
    l.exercises = [{ id: 'a', name: 'Bankdrücken', category: '' }, { id: 'b', name: 'Beinpresse', category: '' }, { id: 'c', name: 'Yoga', category: 'Mobility' }] as any;
    l.profile.exerciseFlags = { b: { archived: true } };
    const ids = (area: 'all' | 'gym' | 'mobility', archived: boolean) => regionsIn(l, area, archived).options.map((r) => r.id);
    expect(ids('all', false)).toEqual(['chest']);
    expect(ids('gym', true)).toEqual(['chest', 'legs']);
    expect(ids('mobility', true)).toEqual([]);
  });
  it('erkannte Muskeln werden nicht gespeichert, gewählte schon', async () => {
    const app = await signedIn();
    const a = add(app, { name: 'Beinpresse eng' });
    const b = add(app, { name: 'Beinpresse weit', muscles: { glutes: 1 } });
    const { exerciseFlags } = lib(app).profile;
    expect(exerciseFlags[a]).not.toHaveProperty('muscles');
    expect(detectedMuscles(lib(app), findExercise(lib(app), a)!)).toMatchObject({ quads: 1 });
    expect(exerciseFlags[b].muscles).toEqual({ glutes: 1 });
    change(app, b, { muscles: null });
    expect(lib(app).profile.exerciseFlags[b]).not.toHaveProperty('muscles');
  });
});

describe('ohne Konto', () => {
  it('ergänzt Notiz und Muskeln, die im Konto fehlen, und lässt Vorhandenes', async () => {
    const app = boot();
    change(app, 'e1', { notes: 'Sitzhöhe 4', muscles: { chest: 1 }, bodyweight: true });
    change(app, 'e2', { notes: 'Gast' });
    app.exerciseActions.setArchived('e1', true);
    profile().exercise_flags.k = { muscles: { quads: 1 } };
    mockDb.tables.exercises.push(
      { id: 'alt', user_id: 'anna', name: 'Kniebeugen', category: '', notes: 'alt', domain: 'gym', updated_at: 1 },
      { id: 'k', user_id: 'anna', name: 'Kniebeugen', category: '', notes: 'Konto', domain: 'gym', updated_at: 1 },
    );
    profile().exercise_flags.alt = { archived: true };
    await app.signIn('a', 'b');
    await app.syncNow();
    app.adoptGuest();
    await app.syncNow();
    expect(mockDb.tables.exercises.map((x) => [x.id, x.notes])).toEqual([['x1', 'Sitzhöhe 4'], ['x2', null], ['alt', 'alt'], ['k', 'Konto']]);
    expect(profile().exercise_flags).toEqual({
      x1: { bodyweight: true, neu: 1, muscles: { chest: 1 } }, fremd: { archived: true }, k: { muscles: { quads: 1 } }, alt: { archived: true },
    });
  });

  it('zwei gleichnamige und reine Angaben zu Startübungen gehen nicht verloren', async () => {
    const app = boot();
    change(app, 'e1', { notes: 'Sitz 4', bodyweight: true });
    add(app, { name: 'bankdrücken', notes: 'eng', muscles: { chest: 1 } });
    change(app, 'e2', { muscles: { quads: 1 } });
    await app.signIn('a', 'b');
    await app.syncNow();
    expect(app.getState().guestWaiting).toBe(3);
    app.adoptGuest();
    await app.syncNow();
    expect(mockDb.tables.exercises.find((x) => x.id === 'x1')).toMatchObject({ notes: 'Sitz 4' });
    expect(profile().exercise_flags.x1).toMatchObject({ bodyweight: true, muscles: { chest: 1 } });
    const squat = mockDb.tables.exercises.find((x) => x.name === 'Kniebeugen')!;
    expect(profile().exercise_flags[squat.id]).toMatchObject({ muscles: { quads: 1 } });
  });

  it('ein anderer Typ an einer Startübung geht mit', async () => {
    const app = boot();
    change(app, 'e8', { type: 'isometric' });
    await app.signIn('a', 'b');
    await app.syncNow();
    expect(app.getState().guestWaiting).toBe(1);
    app.adoptGuest();
    await app.syncNow();
    const press = mockDb.tables.exercises.find((x) => x.name === 'Beinpresse')!;
    expect(profile().exercise_flags[press.id]).toMatchObject({ type: 'isometric' });
  });

  it('im Konto gelöschte Übungen behalten in alten Trainings ihren Namen', async () => {
    const app = boot();
    change(app, 'e3', { notes: 'Gürtel' });
    mockDb.tables.workouts = [{ id: 'w', user_id: 'anna', date: 1, start_time: 1, updated_at: 1, exercises: [{ exId: 'e3', exName: 'Schrägbank', sets: [{ weight: 50, reps: 8 }] }] }];
    await app.signIn('a', 'b');
    await app.syncNow();
    app.adoptGuest();
    await app.syncNow();
    expect(mockDb.tables.exercises.find((x) => x.name === 'Kreuzheben')!.id).not.toBe('e3');
  });

  it('Angaben zu einer wieder gelöschten Übung bieten nichts zum Übernehmen an', async () => {
    const app = boot();
    app.exerciseActions.remove(add(app, { name: 'Dips' }));
    await app.signIn('a', 'b');
    expect(app.getState().guestWaiting).toBe(0);
  });

  it('eigene Übungen bekommen auch dort Name und Pause', () => {
    const app = boot();
    const id = add(app, { name: 'Kreuzheben breit' });
    start(app, id);
    expect(app.restSecFor(app.getState(), { exId: id, sets: [] })).toBe(150);
  });

  it('kommt alles ins Konto, ohne Doppeltes', async () => {
    const app = boot();
    const own = add(app, { name: 'Zercher', bodyweight: true });
    add(app, { name: 'Unbenutzt' });
    const twin = add(app, { name: 'seilspringen', type: 'time' });
    change(app, 'e4', { name: 'Presse' });
    app.exerciseActions.remove('e7');
    template(app, ['e1', 'e2', own, twin]);
    train(app, own);
    train(app, 'e1');
    await app.signIn('a', 'b');
    await app.syncNow();
    expect(app.getState().guestWaiting).toBe(7);
    mockDb.tables.exercises.push({ id: 'e2', user_id: 'anna', name: 'Etwas anderes', category: '', updated_at: 1 });
    await app.syncNow();
    app.adoptGuest();
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'idle', edits: [], guestWaiting: 0, localWorkouts: [] });
    const names = mockDb.tables.exercises.map((x) => x.name);
    expect(names.sort()).toEqual(['Bankdrücken', 'Etwas anderes', 'Kniebeugen', 'Presse', 'Seilspringen', 'Unbenutzt', 'Zercher']);
    const squat = mockDb.tables.exercises.find((x) => x.name === 'Kniebeugen')!;
    expect(squat.id).not.toBe('e2');
    expect(mockDb.tables.templates[0]).toMatchObject({ exercise_ids: ['x1', squat.id, own, 'x2'], targets: { x1: { sets: 3 } } });
    expect(mockDb.tables.workouts.map((w) => w.exercises[0].exId).sort()).toEqual([own, 'x1'].sort());
    expect(profile().exercise_flags[own]).toMatchObject({ bodyweight: true });
    expect(profile()).toMatchObject({ active_program_id: 'p' });
    await app.signOut();
    expect(lib(app)).toMatchObject({ templates: [], workouts: [] });
    expect(lib(app).exercises).toHaveLength(10);
  });

  it('Gelöschte Standardübung landet nicht unter einer fremden Übung', async () => {
    const app = boot();
    mockDisk.set('local:guest', JSON.stringify([workout({ exercises: [{ exId: 'x1', exName: 'Alt', exType: 'time', sets: [{ secs: 30 }] }] })]));
    const again = boot();
    await again.signIn('a', 'b');
    await again.syncNow();
    again.adoptGuest();
    expect(lib(again).workouts[0].exercises[0]).toMatchObject({ isCustom: true, customName: 'Alt', exType: 'time' });
    expect(lib(again).workouts[0].exercises[0]).not.toHaveProperty('exId');
    expect(app).toBeTruthy();
  });
});

describe('Einseitig und Art der Maschine', () => {
  const base = (flags: object) => {
    const l = library({ exercises: [{ id: 'a', name: 'Beinpresse', category: 'Beine' }] });
    l.profile = { ...l.profile, exerciseFlags: { a: flags as never } };
    return l;
  };
  const edit = (flags: object, patch: Partial<ExerciseForm>) => {
    const l = base(flags);
    const old = findExercise(l, 'a')!;
    const before = formOf(l, old);
    return editedExercise(l, old, 'a', before, { ...before, ...patch }).flags;
  };
  const press = { exId: 'a', sets: [] };

  it('steht nur da, wo es angegeben ist, und lässt sich zurücknehmen', () => {
    expect(edit({}, { notes: 'x' })).toEqual({});
    expect(edit({ neu: 1 }, { unilateral: true, machine: 'stack' })).toEqual({ neu: 1, unilateral: true, machine: 'stack' });
    expect(edit({ neu: 1, unilateral: true, machine: 'stack' }, { unilateral: false, machine: null })).toEqual({ neu: 1 });
    expect(edit({ unilateral: true, machine: 'plates' }, { notes: 'x' })).toEqual({ unilateral: true, machine: 'plates' });
  });
  it('fällt weg, wenn es nicht mehr passt', () => {
    expect(edit({ unilateral: true, machine: 'stack' }, { type: 'isometric' })).toEqual({ unilateral: true, type: 'isometric', domain: 'gym' });
    expect(edit({ unilateral: true, machine: 'stack' }, { type: 'cardio' })).not.toHaveProperty('unilateral');
    expect(edit({ machine: 'stack' }, { bodyweight: true })).toEqual({ bodyweight: true });
  });
  it('Unbekanntes bleibt gespeichert, gilt aber als nicht angegeben', () => {
    const odd = { machine: 'neu', unilateral: 'ja' };
    expect(formOf(base(odd), findExercise(base(odd), 'a')!)).toMatchObject({ machine: null, unilateral: false });
    expect(edit(odd, { notes: 'x' })).toEqual(odd);
  });
  it('bestimmt, ob es den Scheibenrechner gibt', () => {
    expect(usesPlates(base({}), press)).toBe(true);
    expect(usesPlates(base({ machine: 'stack' }), press)).toBe(false);
    expect(usesPlates(base({ machine: 'plates' }), press)).toBe(true);
    expect(usesPlates(base({ machine: 'plates', unilateral: true }), press)).toBe(false);
    const bench = library();
    expect(usesBarbell(bench, { exId: 'e1', sets: [] })).toBe(true);
    bench.profile = { ...bench.profile, exerciseFlags: { e1: { machine: 'plates' } } };
    expect(usesBarbell(bench, { exId: 'e1', sets: [] })).toBe(false);
  });
  it('an der Maschine zählt keine Stange mit', () => {
    const app = boot();
    expect(app.barOf(app.getState(), { exId: 'e8', sets: [] })).toBe(20);
    change(app, 'e8', { machine: 'plates' });
    const bar = () => app.barOf(app.getState(), { exId: 'e8', sets: [] });
    expect(bar()).toBe(0);
    // Jede Angabe hat ihren eigenen Platz, auch auf dem Rückweg.
    app.updatePrefs({ bars: { 'kg:e8': 15, [app.barKey(app.getState(), { exId: 'e8', sets: [] })]: 45 } });
    expect(bar()).toBe(45);
    app.workoutActions.start({ id: 'w', date: 1, startTime: Date.now(), exercises: [{ exId: 'e8', sets: [] }] } as Workout);
    app.workoutActions.updateSet(0, 0, { weight: 100, reps: 8 });
    app.workoutActions.addWarmup(0);
    expect(app.getState().current!.exercises[0].sets.map((s) => s.weight)).toEqual([45, 60, 80, 100]);
    change(app, 'e8', { machine: null });
    expect(bar()).toBe(15);
  });
  it('das Volumen zählt beide Seiten', () => {
    const done = { id: 'w', date: 1, startTime: 1, exercises: [{ exId: 'a', sets: [strength(20, 10), strength(10, 10, { type: 'W' })] }] } as Workout;
    const finished = finishWorkout(base({ unilateral: true }), done);
    expect(finished.exercises[0].unilateral).toBe(true);
    expect(summarize(base({}), finished).volumeKg).toBe(400);
    // Vor der Umstellung Gespeichertes bleibt, wie es war.
    expect(summarize(base({ unilateral: true }), finishWorkout(base({}), done)).volumeKg).toBe(200);
  });
  it('Dehnen je Seite zählt doppelte Minuten', () => {
    const l = library({ exercises: [{ id: 'a', name: 'Hüftbeuger', category: 'Dehnen' }] });
    l.profile = { ...l.profile, exerciseFlags: { a: { unilateral: true } } };
    const done = finishWorkout(l, { id: 'w', date: 1, startTime: 1, exercises: [{ exId: 'a', sets: [{ minutes: 2 }, { minutes: 2 }] }] } as Workout);
    expect(summarize(l, done).mobility.minutes).toBe(8);
  });
  it('ohne Maschine richtet sich das Körpergewicht wieder nach dem Namen', () => {
    const before = newForm();
    const typed = withName(withMachine(before, 'stack', before), 'Klimmzüge', before);
    expect(typed.bodyweight).toBe(false);
    expect(withMachine(typed, null, before)).toMatchObject({ bodyweight: true, machine: null });
  });
  it('einbeinig zählt nur mit Langhantel im Namen als freie Stange', () => {
    const bar = (name: string) => {
      const l = base({ unilateral: true });
      l.exercises[0].name = name;
      return usesBarbell(l, press);
    };
    expect([bar('Kreuzheben einbeinig'), bar('Langhantel Ausfallschritte'), bar('Ausfallschritte (Kurzhantel oder Langhantel)')]).toEqual([false, true, false]);
  });
  it('zu Cardio geworden gilt einseitig nicht mehr', () => {
    expect(isUnilateral(base({ unilateral: true, type: 'cardio' }), 'a')).toBe(false);
  });
  it('am Gewichtsblock nennt der Hinweis kein festes Gewicht', () => {
    const l = (flags: object) => ({ ...base(flags), workouts: [workout({ daysAgo: 3, exercises: [{ exId: 'a', sets: [strength(80, 8, { rpe: 6 })] }] })] });
    const hint = (flags: object) => moreWeightHint(l(flags), workout(), press, 'kg');
    expect(hint({})?.weightKg).toBeGreaterThan(80);
    expect(hint({ machine: 'stack' })).toEqual({ weightKg: null });
  });
  it('kommt ins Konto, auch von einer Startübung ohne Konto', async () => {
    const app = boot();
    change(app, 'e1', { unilateral: true, machine: 'plates' });
    await app.signIn('a', 'b');
    await app.syncNow();
    app.adoptGuest();
    await app.syncNow();
    expect(profile().exercise_flags.x1).toEqual({ bodyweight: true, neu: 1, unilateral: true, machine: 'plates' });
  });
  it('geht beim Teilen mit, Unsinn nicht', () => {
    const t = { id: 't', name: 'T', type: 'training', exerciseIds: ['a'] };
    const read = (flags: object) => sharedItems(library({ exercises: [] }), readShared(templateCode(base(flags), t))!, () => 'n').exercises[0].flags;
    expect(read({ unilateral: true, machine: 'stack' })).toMatchObject({ unilateral: true, machine: 'stack' });
    expect(read({})).not.toHaveProperty('machine');
    const dips = base({ bodyweight: false, machine: 'stack' });
    dips.exercises[0].name = 'Dip-Maschine';
    expect(sharedItems(library({ exercises: [] }), readShared(templateCode(dips, t))!, () => 'n').exercises[0].flags).toMatchObject({ bodyweight: false, machine: 'stack' });
    const raw = btoa(JSON.stringify({ v: 't', t, e: [{ id: 'a', name: 'A', type: 'strength', unilateral: 'x', machine: { a: 1 } }] }));
    expect(readShared(raw)!.exercises[0]).toMatchObject({ unilateral: false, machine: null });
  });
});

describe('Sportarten aus dem Lab im Abgleich', () => {
  const sport = { id: 's', name: 'Boxen', icon: 'boxing', domain: 'gym' as const, fields: [], draft: false, archived: false };

  it('gelöscht, aber anderswo benutzt: Sie kommt ins Archiv', async () => {
    mockDb.tables.sports = [{ ...sport, user_id: 'anna', updated_at: 1 }, { ...sport, id: 'frei', name: 'Yoga', user_id: 'anna', updated_at: 1 }];
    const app = await signedIn();
    mockDb.tables.workouts = [{ id: 'w', user_id: 'anna', start_time: 1, date: 1, exercises: [{ isCustom: true, sportId: 's', sets: [{ secs: 60 }] }] }];
    app.deleteItem('sports', 's');
    app.deleteItem('sports', 'frei');
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'idle', edits: [] });
    expect(mockDb.tables.sports).toMatchObject([{ id: 's', archived: true }]);
  });

  it('Tabelle fehlt noch: Die Sportart wartet, der Abgleich gilt trotzdem als gelungen', async () => {
    const app = await signedIn();
    app.saveItem('sports', sport);
    mockDb.hooks.before = (_op, table) => { mockDb.hooks.reject = table === 'sports' ? { code: 'PGRST205' } : undefined; };
    await app.syncNow();
    expect(app.getState()).toMatchObject({ sync: 'idle', edits: [{ id: 's' }] });
    mockDb.hooks.before = undefined;
    mockDb.hooks.reject = undefined;
    await app.syncNow();
    expect(app.getState().edits).toEqual([]);
    expect(mockDb.tables.sports).toMatchObject([{ id: 's' }]);
  });
});
