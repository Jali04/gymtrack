import {
  adoptWorkout, blankSet, bestOf, dropLoneSupersets, endTimeOf, fillFromGhost, finishWorkout, ghostSet, lastTime,
  markDone, markUndone, nextInSuperset, prepareEntry, previousBest, recordIn, repeatWorkout, setHasData, easeInHint, valuesAreOld,
  summarize, todaysPlan, workoutFromTemplate,
} from '../src/core/workout';
import { emptyLibrary, entryType, exerciseType, pickerExercises, workoutDomain } from '../src/core/exercises';
import type { Library, Workout } from '../src/core/types';
import { DAY, library, NOW, strength, workout } from './fixtures';

const bench = (...sets: ReturnType<typeof strength>[]) => ({ exId: 'e1', sets });

describe('Letztes Mal', () => {
  const lib = library({
    workouts: [
      workout({ id: 'push', daysAgo: 7, templateId: 't1', templateName: 'Push', exercises: [bench(strength(80, 8))] }),
      workout({ id: 'full', daysAgo: 2, templateId: 't2', templateName: 'Ganzkörper', exercises: [bench(strength(60, 12))] }),
    ],
  });

  it('nimmt den gleichen Trainingstag, auch wenn ein anderer neuer ist', () => {
    const last = lastTime(lib, workout({ templateId: 't1' }), bench());
    expect(last).toMatchObject({ otherDay: null, sets: [{ weight: 80 }] });
  });

  it('nennt sonst den Tag, von dem die Werte stammen', () => {
    expect(lastTime(lib, workout({ templateId: 't3', templateName: 'Neu' }), bench())).toMatchObject({
      otherDay: 'Ganzkörper', sets: [{ weight: 60 }],
    });
  });

  it('vergleicht nur Einträge in der gleichen Einheit', () => {
    const changed = library({ workouts: [workout({ daysAgo: 1, exercises: [{ exId: 'e1', exType: 'time', sets: [{ secs: 60 }] }] })] });
    expect(lastTime(changed, workout(), bench())).toBeNull();
  });

  it('ordnet Arbeitssätze Arbeitssätzen zu, auch mit Aufwärmsätzen davor', () => {
    const last = { sets: [strength(40, 8, { type: 'W' }), strength(80, 8), strength(75, 8)], date: 0, otherDay: null };
    const today = [strength(0, 0, { type: 'W' }), strength(0, 0, { type: 'W' }), strength(0, 0), strength(0, 0)];
    expect(today.map((_, i) => ghostSet(today, i, last)?.weight)).toEqual([40, undefined, 80, 75]);
  });

  it('bereitet leere Sätze wie beim letzten Mal vor, ohne Werte einzutragen', () => {
    const entry = prepareEntry(lib, workout({ templateId: 't1' }), bench());
    expect(entry.sets).toEqual([{ type: 'N', weight: null, reps: null, rpe: null, done: false }]);
  });
});

describe('Sätze', () => {
  it('füllt nur leere Felder mit den Werten vom letzten Mal', () => {
    const typed = { ...blankSet('strength'), weight: 82.5 };
    expect(fillFromGhost(typed, strength(80, 8, { rpe: 9, pr: true }), 'strength')).toEqual({ ...typed, reps: 8 });
  });

  it('hält beim Abhaken die Zeit seit dem vorigen Satz fest und nimmt sie zurück', () => {
    let sets = markDone([strength(80, 8), strength(80, 8)], 0, NOW);
    sets = markDone(sets, 1, NOW + 95_000);
    expect(sets[1]).toMatchObject({ done: true, restActualSec: 95 });
    const undone = markUndone([sets[0], { ...sets[1], pr: true }], 1)[1];
    expect(undone).toEqual({ ...strength(80, 8), done: false });
  });

  it.each([
    [{ type: 'N', weight: 80, reps: null }, false],
    [{ type: 'N', weight: null, reps: 8 }, true],
    [{ km: null, time: '', pace: '' }, false],
    [{ km: null, time: '25:00', pace: '' }, true],
    [{ minutes: 0 }, false],
    [{ secs: 30 }, true],
  ] as const)('erkennt, ob %j Daten hat', (set, expected) => {
    expect(setHasData(set)).toBe(expected);
  });
});

describe('Supersatz', () => {
  const a = { ...bench(strength(80, 8)), supersetGroup: 'x' };
  it('geht zum Partner, solange dort etwas offen ist', () => {
    expect(nextInSuperset([a, { exId: 'e5', supersetGroup: 'x', sets: [strength(0, 0, { done: false })] }], 0)?.exId).toBe('e5');
    expect(nextInSuperset([a, { exId: 'e5', supersetGroup: 'x', sets: [strength(0, 8)] }], 0)).toBeUndefined();
  });
  it('löst sich auf, wenn nur eine Übung übrig ist', () => {
    expect(dropLoneSupersets([a])[0]).not.toHaveProperty('supersetGroup');
  });
});

describe('Rekorde', () => {
  const lib = library({ workouts: [workout({ daysAgo: 7, exercises: [bench(strength(100, 3), strength(140, 1, { type: 'W' }))] })] });
  const before = previousBest(lib, workout(), bench())!;

  it('zählt Aufwärmsätze nicht und braucht eine Vorgeschichte', () => {
    expect(before.weight).toBe(100);
    expect(previousBest(library(), workout(), bench())).toBeNull();
  });
  it('erkennt mehr Gewicht und mehr Wiederholungen', () => {
    expect(recordIn([strength(102.5, 1)], before, 'x')).toMatchObject({ kind: 'weight', value: 102.5 });
    expect(recordIn([strength(100, 5)], before, 'x')).toMatchObject({ kind: 'e1rm' });
    expect(recordIn([strength(100, 3)], before, 'x')).toBeNull();
  });
  it('verschluckt einen Gewichtsrekord nicht wegen eines früheren Wiederholungsrekords', () => {
    expect(recordIn([strength(105, 1)], bestOf(before, [strength(100, 8)]), 'x')).toMatchObject({ kind: 'weight', value: 105 });
  });
});

describe('Beenden', () => {
  const current = workout({
    exercises: [
      { ...bench(strength(40, 8, { type: 'W' }), strength(80, 8), strength(80, 8, { done: false }), { ...blankSet('strength') }) },
      { exId: 'e9', sets: [blankSet('cardio')] },
      { exId: 'e10', sets: [{ minutes: 2, done: true }] },
    ],
  });

  it('lässt nur Leeres weg und hält Typ und Name fest', () => {
    const done = finishWorkout(library(), current, { now: NOW + 3_600_000 });
    expect(done.exercises.map((e) => [e.exId, e.exType, e.exName, e.sets.length])).toEqual([
      ['e1', 'strength', 'Bankdrücken', 3],
      ['e10', 'stretch', 'Hüftbeuger', 1],
    ]);
    expect(done).toMatchObject({ domain: 'mixed', endTime: NOW + 3_600_000 });
  });

  it('kann nicht abgehakte Sätze weglassen', () => {
    expect(finishWorkout(library(), current, { keepUnchecked: false, now: NOW }).exercises[0].sets).toHaveLength(2);
  });

  it('nimmt bei einem vergessenen Training die Zeit des letzten Satzes', () => {
    const forgotten = workout({ exercises: [bench(strength(80, 8, { doneAt: NOW + 1_800_000 }))] });
    expect(endTimeOf(forgotten, NOW + DAY)).toBe(NOW + 1_800_000);
    expect(endTimeOf(forgotten, NOW + 3_600_000)).toBe(NOW + 3_600_000);
    const typed = workout({ exercises: [bench(...Array.from({ length: 12 }, () => strength(80, 8, { done: false })))] });
    expect(endTimeOf(typed, NOW + DAY)).toBe(NOW + 36 * 60_000);
    expect(endTimeOf(workout({ exercises: [{ exId: 'e9', sets: [], hiitSets: [{ totalSec: 230 }] }] }), NOW + DAY)).toBe(NOW + 15 * 60_000);
  });

  it('zählt Volumen und Sätze ohne Aufwärmen', () => {
    const done = finishWorkout(library(), current, { now: NOW + 3_600_000 });
    expect(summarize(library(), done)).toMatchObject({ minutes: 60, sets: 2, warmups: 1, mobility: { minutes: 2, sets: 0 }, volumeKg: 1280 });
  });
});

describe('Nach einer Pause', () => {
  const day = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString().slice(0, 10);
  const lib = (workouts: Workout[], weekStatus: Library['profile']['weekStatus'] = {}) =>
    library({ workouts, profile: { ...emptyLibrary().profile, weekStatus } });
  const press = (daysAgo: number) => workout({ daysAgo, exercises: [bench(strength(80, 8))] });
  const other = (daysAgo: number, domain: 'gym' | 'mobility' = 'gym') => workout({ daysAgo, domain, exercises: [{ exId: domain === 'gym' ? 'e2' : 'e10', sets: [strength(100, 5)] }] });
  const today = workout({ exercises: [{ exId: 'e1', sets: [] }] });
  const comeback = (patch: object) => ({ comeback: { status: 'active', startedAt: NOW - 5 * DAY, sessions: 3, ...patch } });

  it.each<[string, Library, number, boolean, ReturnType<typeof easeInHint>]>([
    ['regelmäßig', lib([press(3)]), 3, false, null],
    ['lange Lücke', lib([press(20)]), 20, true, 'break'],
    ['zweite Einheit nach der Pause: Werte der anderen Übung sind von davor', lib([press(35), other(2)]), 35, true, 'break'],
    ['Mobility verdeckt keine Pause', lib([press(28), other(20, 'mobility'), other(7, 'mobility')]), 28, true, 'break'],
    ['Übung lange nicht gemacht, aber durchtrainiert', lib([press(24), other(16), other(8), other(2)]), 24, true, null],
    ['krank', lib([press(3)], { mode: 'sick' }), 3, true, 'sick'],
    ['krank gewesen, wieder normal', lib([press(9)], { mode: 'normal', absences: [{ mode: 'sick', from: day(8), to: day(1) }] }), 9, true, 'break'],
    ['alte Abwesenheit vor den Werten', lib([press(8)], { mode: 'normal', absences: [{ mode: 'sick', from: day(30), to: day(20) }] }), 8, false, null],
    ['Urlaub vorbei, Modus noch nicht zurückgesetzt', lib([press(2)], { mode: 'vacation', absences: [{ mode: 'vacation', from: day(12), to: day(4) }] }), 2, false, null],
    ['Wiedereinstieg läuft', lib([press(3)], comeback({})), 3, true, 'break'],
    ['Wiedereinstieg geschafft', lib([press(1), other(2), press(3)], comeback({})), 1, false, null],
    ['Wiedereinstieg abgelaufen', lib([press(3)], comeback({ expiresAt: NOW - DAY })), 3, false, null],
  ])('%s', (_name, account, valuesDaysAgo, old, hint) => {
    expect(valuesAreOld(account, today, NOW - valuesDaysAgo * DAY)).toBe(old);
    expect(easeInHint(account, today)).toBe(hint);
  });

  it('noch nie trainiert: kein Hinweis', () => expect(easeInHint(library(), today)).toBeNull());
});

it('alte Laufzeit wird nicht zu einer neuen Strecke übernommen', () => {
  const ghost = { km: 5, time: '25:00' };
  expect(fillFromGhost({ km: 10, time: '' }, ghost, 'cardio')).toEqual({ km: 10, time: '' });
  expect(fillFromGhost({ km: null, time: '' }, ghost, 'cardio')).toEqual({ km: 5, time: '25:00', pace: '5:00' });
});

it('Rundung in lbs ist kein Rekord', () => {
  expect(recordIn([strength(80.0137, 8)], { weight: 80, e1rm: 101.4, reps: 0 }, 'x')).toBeNull();
  expect(recordIn([strength(80.5, 8)], { weight: 80, e1rm: 101.4, reps: 0 }, 'x')).toMatchObject({ kind: 'weight' });
});

describe('Starten', () => {
  const tmpl = { id: 't1', name: 'Push', type: 'training', exerciseIds: ['e1'] };
  const program = { id: 'p', name: 'Plan', schedule: { '2': 't1', '3': 'weg' } };
  const lib = library({ templates: [tmpl], programs: [program], profile: { ...emptyLibrary().profile, activeProgramId: 'p' } });

  it('kennt den Plan für heute, Ruhetage und gelöschte Vorlagen', () => {
    expect(todaysPlan(lib, new Date(2026, 11, 22))).toMatchObject({ kind: 'template', template: { id: 't1' } });
    expect(todaysPlan(lib, new Date(2026, 11, 21)).kind).toBe('rest');
    expect(todaysPlan(lib, new Date(2026, 11, 23)).kind).toBe('none');
  });

  it('wiederholt Übungen ohne Sätze und Notizen', () => {
    const last = workout({ templateId: 't1', exercises: [{ ...bench(strength(80, 8)), note: 'alt', restSec: 120 }] });
    expect(repeatWorkout(lib, last).exercises).toEqual([{ exId: 'e1', sets: [], restSec: 120 }]);
    const withGone = { ...tmpl, exerciseIds: ['e1', 'weg'] };
    expect(workoutFromTemplate(lib, withGone)).toMatchObject({ templateId: 't1', templateName: 'Push', exercises: [{ exId: 'e1', sets: [] }] });
  });
});

describe('Übungen', () => {
  const lib = library({
    exercises: [
      { id: 'a', name: 'Plank', category: 'Core' },
      { id: 'b', name: 'Yoga', category: 'Mobility' },
      { id: 'c', name: 'Überzüge', category: 'Eigene' },
      { id: 'd', name: 'Alt', category: '' },
    ],
    profile: {
      ...emptyLibrary().profile,
      exerciseFlags: { a: { type: 'isometric' }, d: { archived: true } },
      customCategories: { Eigene: 'time' },
    },
  });
  it('leitet den Typ wie die Web-App her', () => {
    expect(lib.exercises.map((e) => exerciseType(lib, e))).toEqual(['isometric', 'strength', 'time', 'strength']);
    expect(entryType(lib, { isCustom: true, customCategory: 'Dehnen', sets: [] })).toBe('stretch');
    expect(workoutDomain(lib, workout({ exercises: [{ exId: 'b', sets: [] }] }))).toBe('mobility');
  });
  it('sucht ohne Umlaute und versteckt Archiviertes', () => {
    expect(pickerExercises(lib, 'uberz').map((e) => e.id)).toEqual(['c']);
    expect(pickerExercises(lib, '').map((e) => e.id)).not.toContain('d');
  });
});

it('Übernahme ins Konto ordnet nie einer fremden Übung zu', () => {
  const account = library({ exercises: [{ id: 'e1', name: 'Schrägbank', category: '' }, { id: 'e2', name: 'Kniebeugen', category: '' }] });
  const adopted = adoptWorkout(workout({ exercises: [bench(strength(80, 8)), { exId: 'e2', sets: [] }] }), account);
  expect(adopted.exercises[0]).toMatchObject({ isCustom: true, customName: 'Bankdrücken', exType: 'strength' });
  expect(adopted.exercises[0]).not.toHaveProperty('exId');
  expect(adopted.exercises[1]).toMatchObject({ exId: 'e2' });
});
