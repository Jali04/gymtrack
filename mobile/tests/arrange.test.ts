// Supersatz, Tauschen, Vorlage anpassen, Teilen und eigene Scheiben.
import { gunzipSync, strFromU8 } from 'fflate';

import { linkSuperset, openSetsFor, partnersOf, similarExercises, swapEntry, templateFromWorkout, unlinkSuperset } from '../src/core/arrange';
import { emptyLibrary } from '../src/core/exercises';
import { programCode, readShared, sharedItems, templateCode } from '../src/core/share';
import type { Library, Program, Template, WorkoutEntry } from '../src/core/types';
import { platesPerSide } from '../src/core/loading';
import { nextInSuperset } from '../src/core/workout';
import { library, strength, workout } from './fixtures';

const mockDisk = new Map<string, string>();
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => void mockDisk.set(k, v), remove: (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));

const store = () => {
  jest.resetModules();
  return require('../src/state/store') as typeof import('../src/state/store');
};
beforeEach(() => mockDisk.clear());

const entries = (...ids: string[]): WorkoutEntry[] => ids.map((exId) => ({ exId, key: exId, sets: [] }));
const order = (list: WorkoutEntry[]) => list.map((e) => e.exId).join();
const template = (exerciseIds: string[], patch: Partial<Template> = {}): Template => ({ id: 't1', name: 'Push', type: 'training', exerciseIds, ...patch });

describe('Supersatz', () => {
  it('verbindet zwei Übungen, stellt sie nebeneinander und führt von einer zur nächsten', () => {
    const linked = linkSuperset(entries('a', 'b', 'c', 'd'), 0, 2);
    expect(order(linked)).toBe('a,c,b,d');
    expect(partnersOf(linked, 0).map((e) => e.exId)).toEqual(['c']);
    expect(nextInSuperset(linked, 0)?.exId).toBe('c');
    expect(nextInSuperset(linked, 1)).toBeUndefined();
  });

  it('kann von unten nach oben verbinden und eine dritte Übung aufnehmen', () => {
    const two = linkSuperset(entries('a', 'b', 'c', 'd'), 2, 0);
    expect(order(two)).toBe('b,c,a,d');
    const three = linkSuperset(two, 1, 0);
    expect(order(three)).toBe('c,a,b,d');
    expect(partnersOf(three, 0)).toHaveLength(2);
    expect(order(linkSuperset(three, 0, 1))).toBe('c,a,b,d');
  });

  it('holt eine Übung aus einem anderen Supersatz, der Rest davon ist dann keiner mehr', () => {
    const first = linkSuperset(entries('a', 'b', 'c'), 0, 1);
    const moved = linkSuperset(first, 2, 1);
    expect(order(moved)).toBe('a,c,b');
    expect(moved[0].supersetGroup).toBeUndefined();
    expect(partnersOf(moved, 1).map((e) => e.exId)).toEqual(['b']);
  });

  it('löst nur die eine Übung, zu zweit den ganzen Supersatz', () => {
    const three = linkSuperset(linkSuperset(entries('a', 'b', 'c'), 0, 1), 0, 2);
    const two = unlinkSuperset(three, 0);
    expect(two[0].supersetGroup).toBeUndefined();
    expect(partnersOf(two, 1)).toHaveLength(1);
    expect(unlinkSuperset(two, 1).every((e) => !e.supersetGroup)).toBe(true);
  });

  it('wärmt jede Übung für sich auf und wartet nicht auf fertige Intervalle', () => {
    const { workoutActions, getState } = store();
    workoutActions.start(workout({ id: 'x', exercises: [{ exId: 'e1', sets: [] }, { exId: 'e2', sets: [] }] }));
    workoutActions.linkSuperset(0, 1);
    workoutActions.updateSet(0, 0, { type: 'W', weight: 40, reps: 8 });
    expect(workoutActions.checkSet(0, 0)).toMatchObject({ kind: 'done', next: null });
    expect(getState().rest).toBeTruthy();
    workoutActions.addSet(0, 'strength');
    workoutActions.updateSet(0, 1, { type: 'N', weight: 80, reps: 8 });
    expect(workoutActions.checkSet(0, 1)).toMatchObject({ next: 'Kniebeugen' });
    const [a, b] = linkSuperset(entries('a', 'b'), 0, 1);
    expect(nextInSuperset([a, { ...b, hiitSets: [{ rounds: 5 }] }], 0)).toBeUndefined();
  });

  it('bleibt beim Beenden nur, wenn beide Übungen gemacht wurden', () => {
    const { workoutActions, getState } = store();
    workoutActions.start(workout({ id: 'x', exercises: [{ exId: 'e1', sets: [] }, { exId: 'e2', sets: [] }] }));
    workoutActions.linkSuperset(0, 1);
    workoutActions.updateSet(0, 0, { weight: 50, reps: 8 });
    expect(getState().current?.exercises[0].supersetGroup).toBeTruthy();
    expect(workoutActions.finish(true)?.exercises).toEqual([expect.not.objectContaining({ supersetGroup: expect.anything() })]);
  });
});

describe('Übung tauschen', () => {
  it('ersetzt eine unberührte Übung an Ort und Stelle, auch im Supersatz', () => {
    const linked = linkSuperset(entries('a', 'b', 'c'), 0, 1);
    const next = swapEntry(linked, 1, { exId: 'x', sets: [] });
    expect(order(next)).toBe('a,x,c');
    expect(partnersOf(next, 0).map((e) => e.exId)).toEqual(['x']);
  });

  it('behält auch ein nur getipptes Gewicht und lässt sich zurücknehmen', () => {
    const { workoutActions, getState } = store();
    workoutActions.start(workout({ id: 'x', exercises: [{ exId: 'e1', sets: [] }, { exId: 'e2', sets: [] }] }));
    workoutActions.updateSet(0, 0, { weight: 100 });
    workoutActions.setNote(0, 'Griff eng');
    const before = getState().current!.exercises;
    workoutActions.swapExercise(before[0].key!, { exId: 'e3', sets: [] });
    expect(getState().current!.exercises[0].sets[0].weight).toBe(100);
    const undo = getState().swapUndo!;
    workoutActions.undoSwap(undo);
    expect(getState().current!.exercises).toEqual(before);
    // Was seit dem Tausch an der alten dazukam, bleibt.
    workoutActions.swapExercise(before[0].key!, { exId: 'e3', sets: [] });
    workoutActions.updateSet(0, 0, { reps: 5 });
    workoutActions.undoSwap(getState().swapUndo!);
    expect(getState().current!.exercises[0].sets).toHaveLength(before[0].sets.length);
    expect(getState().current!.exercises[0].sets[0]).toMatchObject({ weight: 100, reps: 5 });
    // Schon weitergemacht: Dann bleibt der Tausch.
    workoutActions.swapExercise(before[1].key!, { exId: 'e3', sets: [] });
    workoutActions.updateSet(1, 0, { weight: 20, reps: 10 });
    workoutActions.undoSwap(getState().swapUndo!);
    expect(order(getState().current!.exercises)).toBe('e1,e3');
  });

  it('bringt keine Übung doppelt hinein, lässt andere Zeiten laufen und merkt sich die erste', () => {
    const { workoutActions, getState } = store();
    workoutActions.start(workout({ id: 'x', exercises: [{ exId: 'e1', sets: [] }, { exId: 'e2', sets: [] }] }));
    const key = () => getState().current!.exercises[0].key!;
    workoutActions.swapExercise(key(), { exId: 'e2', sets: [] });
    expect(order(getState().current!.exercises)).toBe('e1,e2');
    workoutActions.startHold(1, 0);
    workoutActions.swapExercise(key(), { exId: 'e3', sets: [] });
    workoutActions.swapExercise(key(), { exId: 'e4', sets: [] });
    expect(getState().current!.exercises[1].sets[0].holdAt).toBeTruthy();
    expect(getState().current!.exercises[0]).toMatchObject({ exId: 'e4', insteadOf: 'e1' });
  });

  it('behält eingetragene Sätze und setzt die neue Übung dahinter', () => {
    const { workoutActions, getState } = store();
    workoutActions.start(workout({ id: 'x', exercises: [{ exId: 'e1', sets: [] }, { exId: 'e2', sets: [] }] }));
    workoutActions.updateSet(0, 0, { weight: 80, reps: 8 });
    workoutActions.addSet(0, 'strength');
    workoutActions.swapExercise(getState().current!.exercises[0].key!, { exId: 'e3', sets: [] });
    const now = getState().current!.exercises;
    expect(order(now)).toBe('e1,e3,e2');
    expect(now[0].sets).toHaveLength(1);
    expect(now[1].sets).toHaveLength(1);
    expect(now[1].key).toBeTruthy();
    expect(now[1].insteadOf).toBe('e1');
    workoutActions.swapExercise('gibt es nicht', { exId: 'e4', sets: [] });
    expect(order(getState().current!.exercises)).toBe('e1,e3,e2');
  });

  it('übernimmt die Zahl der offenen Arbeitssätze, vor einem Dropsatz', () => {
    const lib = library();
    const open = { type: 'N' as const, weight: null, reps: null };
    const old = { exId: 'e1', sets: [strength(80, 8), open, open, open] };
    const drop = { ...open, type: 'D' as const };
    expect(openSetsFor(lib, old, { exId: 'e2', sets: [open] }).sets).toHaveLength(3);
    expect(openSetsFor(lib, old, { exId: 'e2', sets: [open, drop] }).sets.map((s) => s.type)).toEqual(['N', 'N', 'N', 'D']);
    expect(openSetsFor(lib, old, { exId: 'e2', sets: [open, open, open, open, open] }).sets).toHaveLength(3);
    expect(openSetsFor(lib, old, { exId: 'e2', sets: [open, open], eased: { sets: 0.6, why: 'deload' } }).sets).toHaveLength(2);
    expect(openSetsFor(lib, { exId: 'e1', sets: [strength(80, 8)] }, { exId: 'e2', sets: [open, open] }).sets).toHaveLength(1);
  });

  it('schlägt Übungen für dieselben Muskeln vor, keine archivierten', () => {
    const base = emptyLibrary();
    const lib: Library = {
      ...base,
      exercises: [...base.exercises, { id: 'x1', name: 'Schrägbankdrücken', category: 'Brust' }, { id: 'x2', name: 'Brustpresse', category: 'Brust' }, { id: 'x3', name: 'Beinbeuger', category: 'Beine' }],
      profile: { ...base.profile, exerciseFlags: { x2: { archived: true } } },
    };
    const names = similarExercises(lib, lib.exercises.find((x) => x.name === 'Bankdrücken')!).map((x) => x.name);
    expect(names).toContain('Schrägbankdrücken');
    expect(names).not.toContain('Brustpresse');
    expect(names).not.toContain('Beinbeuger');
    expect(names).not.toContain('Bankdrücken');
    const squat = similarExercises(lib, lib.exercises.find((x) => x.name === 'Kniebeugen')!).map((x) => x.name);
    expect(squat).toContain('Beinpresse');
    expect(squat).not.toContain('Kreuzheben');
  });
});

describe('Vorlage anpassen', () => {
  const lib = library();
  const trained = (...ids: string[]) => workout({ templateId: 't1', exercises: ids.map((exId) => ({ exId, sets: [strength(50, 8)] })) });

  it('nimmt Neues auf und lässt heute Ausgelassenes an seinem Platz', () => {
    const changed = templateFromWorkout(lib, template(['e1', 'e2', 'e3']), trained('e1', 'e4', 'e3'));
    expect(changed?.exerciseIds).toEqual(['e1', 'e2', 'e4', 'e3']);
    expect(changed?.added.map((x) => x.id)).toEqual(['e4']);
  });

  it('ersetzt Getauschtes an derselben Stelle mit demselben Ziel, außer es war nur ein Teil', () => {
    const swapped = trained('e1', 'e4');
    swapped.exercises[1].insteadOf = 'e2';
    const plan = template(['e1', 'e2', 'e3'], { targets: { e2: { sets: 3 }, e3: { sets: 2 } } });
    expect(templateFromWorkout(lib, plan, swapped)).toMatchObject({
      exerciseIds: ['e1', 'e4', 'e3'], targets: { e4: { sets: 3 }, e3: { sets: 2 } }, added: [], replaced: [{ from: { id: 'e2' }, to: { id: 'e4' } }],
    });
    const partly = trained('e1', 'e2', 'e4', 'e3');
    partly.exercises[2].insteadOf = 'e2';
    expect(templateFromWorkout(lib, plan, partly)).toBeNull();
    // Zweimal getauscht, die erste davon schon angefangen
    const twice = trained('e4', 'e5', 'e3');
    twice.exercises[0].insteadOf = 'e2';
    twice.exercises[1].insteadOf = 'e4';
    expect(templateFromWorkout(lib, template(['e2', 'e3']), twice)).toMatchObject({ exerciseIds: ['e4', 'e3'], added: [] });
  });

  it('nimmt die Reihenfolge eines Supersatzes nicht als Wunsch', () => {
    const w = trained('e1', 'e3', 'e2');
    w.exercises[0].supersetGroup = w.exercises[1].supersetGroup = 'g';
    expect(templateFromWorkout(lib, template(['e1', 'e2', 'e3']), w)).toBeNull();
  });

  it('erkennt eine andere Reihenfolge und schweigt, wenn nur etwas ausgelassen wurde', () => {
    expect(templateFromWorkout(lib, template(['e1', 'e2', 'e3']), trained('e2', 'e1', 'e3'))).toMatchObject({ exerciseIds: ['e2', 'e1', 'e3'], added: [] });
    expect(templateFromWorkout(lib, template(['e1', 'e2', 'e3']), trained('e1', 'e3'))).toBeNull();
    expect(templateFromWorkout(lib, template(['e1', 'e2', 'e3']), trained('e3'))).toBeNull();
    expect(templateFromWorkout(lib, template(['e1', 'e2']), trained('e1', 'e1', 'e2', 'geloescht'))).toBeNull();
  });

  it('speichert erst im Formular und behält die Zielwerte', () => {
    const { draftActions, saveItem, getState, fullLibrary } = store();
    saveItem('templates', template(['e1', 'e2'], { targets: { e1: { sets: 3 } } }));
    draftActions.openWith('t1', { exerciseIds: ['e1', 'e3', 'e2'], targets: { e1: { sets: 3 } } });
    expect(draftActions.touched()).toBe(false);
    expect(draftActions.changed()).toBe(true);
    expect(fullLibrary(getState()).templates[0].exerciseIds).toEqual(['e1', 'e2']);
    draftActions.save();
    expect(fullLibrary(getState()).templates[0]).toMatchObject({ exerciseIds: ['e1', 'e3', 'e2'], targets: { e1: { sets: 3 } } });
  });
});

describe('Teilen', () => {
  const base = emptyLibrary();
  const own: Library = {
    ...base,
    exercises: [...base.exercises, { id: 'x1', name: 'Landmine Press', category: '', notes: 'Schulter zwickt' }],
    templates: [template(['e1', 'x1'], { targets: { x1: { sets: 4, repsMin: 6, repsMax: 8 } } }), template(['e2'], { id: 't2', name: 'Beine' })],
    profile: { ...base.profile, exerciseFlags: { x1: { type: 'strength', domain: 'gym', muscles: { chest: 1 } } } },
  };
  const program: Program = { id: 'p1', name: 'Plan', schedule: { 1: 't1', 3: 't2', 5: 't1' }, inOrder: true };
  const message = (code: string) => `„Push“ aus DSCPLN.\n\n${code}\nViel Spaß`;
  const unzip = (code: string) => JSON.parse(strFromU8(gunzipSync(Uint8Array.from(atob(code.slice(3)), (x) => x.charCodeAt(0)))));
  let n = 0;
  const newId = () => `neu${++n}`;

  it('überträgt eine Vorlage mit Zielwerten und Muskeln, aber ohne Notizen', () => {
    const shared = readShared(message(templateCode(own, own.templates[0])))!;
    expect(JSON.stringify(shared)).not.toContain('zwickt');
    const { exercises, templates } = sharedItems(library(), shared, newId);
    expect(exercises).toHaveLength(1);
    expect(exercises[0]).toMatchObject({ exercise: { name: 'Landmine Press', notes: null }, flags: { type: 'strength', muscles: { chest: 1 } } });
    const { id } = exercises[0].exercise;
    expect(templates).toEqual([expect.objectContaining({ name: 'Push', exerciseIds: ['e1', id], targets: { [id]: { sets: 4, repsMin: 6, repsMax: 8 } } })]);
    expect(templates[0].id).not.toBe('t1');
  });

  it('überträgt ein Programm und erkennt, was schon da ist', () => {
    const shared = readShared(programCode({ ...own, programs: [program] }, program))!;
    const { templates, program: next } = sharedItems(library(), shared, newId);
    expect(templates.map((x) => x.name)).toEqual(['Push', 'Beine']);
    expect(next).toMatchObject({ name: 'Plan', inOrder: true, schedule: { 1: templates[0].id, 3: templates[1].id, 5: templates[0].id } });
    expect(sharedItems({ ...own, programs: [program] }, shared, newId)).toEqual({ exercises: [], templates: [], program: null });
  });

  it('liest auch Codes der Web-App ohne Typ', () => {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify({ v: 't', t: { id: 5, name: 'Dehnen', exerciseIds: [7, 7, 8] }, e: [{ id: 7, name: 'Wadendehnung', category: 'Dehnen' }] }))));
    expect(readShared(code)).toMatchObject({ templates: [{ id: '5', exerciseIds: ['7'] }], exercises: [{ type: 'stretch', domain: 'mobility' }] });
  });

  it('lehnt Kaputtes ab, statt abzustürzen', () => {
    const pack = (x: unknown) => btoa(JSON.stringify(x));
    const e = [{ id: 'a', name: 'A' }];
    for (const text of ['', 'Hallo', 'gz:AAAA', 'gz:!!!', pack(null), pack([]), pack({ v: 't' }), pack({ v: 't', t: { id: 'x', name: 'X', exerciseIds: ['b'] }, e }),
      pack({ v: 't', t: { id: 'x', name: { a: 1 }, exerciseIds: ['a'] }, e }), pack({ v: 'p', p: { name: 'P', schedule: { 1: 'fehlt' } }, t: [{ id: 'x', name: 'X', exerciseIds: ['a'] }], e }), 'x'.repeat(200_001)]) {
      expect(readShared(text)).toBeNull();
    }
    const odd = readShared(pack({ v: 't', t: { id: 'x', name: 'X'.repeat(500), exerciseIds: ['a', { b: 1 }], targets: { a: { sets: 'viele', repsMin: 1e9 } } }, e: [{ id: 'a', name: 'A', type: 'böse', muscles: { chest: 99, __proto__: 1, lats: 1 } }] }))!;
    expect(odd.templates[0].name).toHaveLength(80);
    expect(odd.templates[0].targets).toEqual({ a: { repsMin: 50, repsMax: 50 } });
    expect(odd.exercises[0]).toMatchObject({ type: 'strength', muscles: { lats: 1 } });
  });

  it('lässt nur Namen durch, die sich auch hochladen lassen', () => {
    const e = [{ id: 'a', name: `A\u0000\u202Eb` }, { id: 'a', name: 'Anders' }, { id: 'c', name: `${'x'.repeat(79)}💪💪` }, { id: 'd', name: 'D', category: '__proto__' }, { id: 'f', name: 'F', category: 'constructor' }];
    const shared = readShared(btoa(unescape(encodeURIComponent(JSON.stringify({ v: 't', t: { id: 't', name: 'T', exerciseIds: ['a', 'c', 'd', 'f'] }, e })))))!;
    expect(shared.exercises.map((x) => x.name)).toEqual(['Ab', `${'x'.repeat(79)}💪`, 'D', 'F']);
    expect(shared.exercises.map((x) => x.type)).toEqual(Array(4).fill('strength'));
  });

  it('übersetzt alte Muskelgruppen, lässt Ruhetage weg und liest alte Zahlen-IDs', () => {
    const e = [{ id: 'a', name: 'Eigene', type: 'strength', muscles: { back: 1, biceps: 0.5 } }];
    const t = [{ id: 't', name: 'T', exerciseIds: ['a'] }, { id: 'r', name: 'Ruhe', type: 'rest', exerciseIds: ['a'] }];
    const shared = readShared(btoa(JSON.stringify({ v: 'p', p: { id: 'p', name: 'P', schedule: { 1: 't', 3: 'r' } }, t, e })))!;
    expect(shared.templates.map((x) => x.name)).toEqual(['T']);
    expect(shared.program!.schedule).toEqual({ 1: 't' });
    expect(Object.keys(shared.exercises[0].muscles!).length).toBeGreaterThan(1);
    const old = { ...own, templates: [{ ...own.templates[0], id: '1699' }] };
    expect(readShared(programCode(old, { ...program, schedule: { 1: 1699 as unknown as string } }))?.templates).toHaveLength(1);
  });

  it('schickt keine selbst benannten Kategorien und keine fehlenden Vorlagen mit', () => {
    const lib = { ...own, exercises: own.exercises.map((x) => (x.id === 'x1' ? { ...x, category: 'Reha Knie' } : x)) };
    const raw = JSON.stringify(unzip(programCode(lib, { ...program, schedule: { ...program.schedule, 2: 'ruhetag-7' } })));
    expect(raw).not.toMatch(/Reha|zwickt|ruhetag/);
  });

  it('nimmt eine gleichnamige Vorlage mit anderen Zielwerten als neue', () => {
    const shared = readShared(templateCode(own, own.templates[0]))!;
    expect(sharedItems({ ...own, templates: [{ ...own.templates[0], targets: null }] }, shared, newId).templates).toHaveLength(1);
  });

  it('legt alles im Bestand an, nur einmal, und holt Archiviertes zurück', () => {
    const { addShared, getState, fullLibrary, exerciseActions } = store();
    exerciseActions.setArchived('e1', true);
    const shared = readShared(templateCode(own, own.templates[0]))!;
    expect(addShared(shared)).toBe(true);
    expect(addShared(shared)).toBe(false);
    const lib = fullLibrary(getState());
    expect(lib.templates).toHaveLength(1);
    expect(lib.exercises.filter((x) => x.name === 'Landmine Press')).toHaveLength(1);
    expect(lib.profile.exerciseFlags.e1?.archived).toBeUndefined();
  });
});

describe('Scheiben', () => {
  it('findet die genaueste Kombination, auch wenn „größte zuerst“ nicht aufgeht', () => {
    expect(platesPerSide(28, 20, [25, 20, 15, 10, 5, 2.5, 2, 1.25])).toEqual({ plates: [2, 2], missing: 0 });
    expect(platesPerSide(80, 20, [20, 15])).toEqual({ plates: [15, 15], missing: 0 });
    expect(platesPerSide(33, 20, [5])).toEqual({ plates: [5], missing: 3 });
    expect(platesPerSide(60, 20, [])).toEqual({ plates: [], missing: 40 });
    expect(platesPerSide(24, 20, [5])).toEqual({ plates: [], missing: 4 });
  });

  it('bleibt auch bei krummen Scheiben und hohen Gewichten schnell und nie zu schwer', () => {
    const start = Date.now();
    const { plates, missing } = platesPerSide(400, 20, [20.411, 11.34, 4.536, 1.134])!;
    expect(plates.reduce((a, b) => a + b, 0) * 2 + 20).toBeLessThanOrEqual(400);
    expect(missing).toBeLessThan(2);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('gehört zum Gerät und verschwindet mit dem Konto', () => {
    const { updatePrefs, forgetScope, switchScope, getState } = store();
    switchScope('konto');
    updatePrefs({ plates: { kg: [20, 10] } });
    forgetScope('konto');
    expect(getState().prefs.plates).toBeUndefined();
  });
});
