// Anstrengung, Pausen, Rekorde, Aufwärmen und Scheiben.
import { firstNewExercise, moreWeightHint, repsLeft, rpeFromLeft, setToRate } from '../src/core/effort';
import { equipment, platesPerSide, warmupSets } from '../src/core/loading';
import { autoRestSec } from '../src/core/rest';
import { bestOf, previousBest, recordIn } from '../src/core/workout';
import type { Library } from '../src/core/types';
import { DAY, library, NOW, strength, workout } from './fixtures';

const entry = (exId: string, ...sets: ReturnType<typeof strength>[]) => ({ exId, sets });
const day = (daysAgo: number, ...sets: ReturnType<typeof strength>[]) => workout({ daysAgo, exercises: [entry('e1', ...sets)] });
const hint = (...workouts: ReturnType<typeof day>[]) => moreWeightHint(library({ workouts }), workout(), entry('e1'), 'kg');

it('Hinweis zum Gewicht nur bei der ersten neuen Kraftübung', () => {
  const lib = library({ workouts: [day(3, strength(80, 8))] });
  const now = (...ids: string[]) => workout({ exercises: ids.map((id) => entry(id)) });
  expect(firstNewExercise(lib, now('e1', 'e5', 'e9', 'e10', 'e2', 'e3'))).toBe(4);
  expect(firstNewExercise(lib, now('e1'))).toBe(-1);
  expect(firstNewExercise(lib, workout({ exercises: [entry('e2', strength(60, 8)), entry('e3', strength(60, 8), strength(60, 8, { done: false }))] }))).toBe(1);
});

describe('Anstrengung', () => {
  it('wird als RPE gespeichert', () => {
    expect([0, 1, 2, 3, 4].map(rpeFromLeft)).toEqual([10, 9, 8, 7, 6]);
    expect(repsLeft(strength(80, 8, { rpe: 8.5 }))).toBe(1.5);
    expect(repsLeft(strength(80, 8))).toBeNull();
  });
  it('fragt nur nach dem zuletzt abgehakten Arbeitssatz', () => {
    const a = strength(80, 8, { doneAt: 1 });
    const b = strength(80, 8, { doneAt: 2 });
    expect(setToRate(workout({ exercises: [entry('e1', a, b)] }))).toBe(b);
    expect(setToRate(workout({ exercises: [entry('e1', a, { ...b, rpe: 8 })] }))).toBeNull();
    expect(setToRate(workout({ exercises: [entry('e1', a, { ...b, type: 'W' })] }))).toBeNull();
    expect(setToRate(workout())).toBeNull();
  });
  it('rät erst zu mehr Gewicht, wenn wirklich Luft war', () => {
    const rated = (rpe: number | null, weight = 80) => strength(weight, 8, { rpe });
    expect(hint(day(3, rated(8), rated(7)))).toBeNull();
    expect(hint(day(3, rated(7), rated(7)))).toEqual({ weightKg: 82.5 });
    expect(hint(day(3, rated(8)), day(7, rated(8)))).toEqual({ weightKg: 82.5 });
    expect(hint(day(3, rated(8)), day(7, rated(8, 77.5)))).toBeNull();
    expect(hint(day(3, rated(6), rated(null)))).toBeNull();
    expect(hint(day(3, rated(6, 12)))).toEqual({ weightKg: null });
    expect(hint(day(3, rated(6, 120)))).toEqual({ weightKg: 125 });
  });
  it('rät nicht dagegen an: Deload, sonst üblich schwerer, Unterstützung', () => {
    const easy = strength(80, 8, { rpe: 6 });
    const today = new Date(NOW).toISOString().slice(0, 10);
    const from = new Date(NOW - 4 * DAY).toISOString().slice(0, 10);
    const lib = (weekStatus: Library['profile']['weekStatus'], name = 'Bankdrücken') => library({
      exercises: [{ id: 'e1', name, category: '' }], workouts: [day(3, easy)], profile: { ...library().profile, weekStatus },
    });
    const ask = (l: ReturnType<typeof lib>) => moreWeightHint(l, workout(), entry('e1'), 'kg');
    expect(ask(lib({}))).not.toBeNull();
    expect(ask(lib({ absences: [{ id: 'd', mode: 'deload', from: today, to: null }] }))).toBeNull();
    expect(ask(lib({ absences: [{ id: 'd', mode: 'deload', from, to: from.slice(0, 8) + String(Number(from.slice(8)) + 1).padStart(2, '0') }] }))).toBeNull();
    expect(ask(lib({}, 'Klimmzüge assistiert'))).toBeNull();
    expect(hint(day(3, strength(55, 8, { rpe: 6 })), day(7, strength(80, 8)))).toBeNull();
  });
  it('schlägt glatte Stufen vor', () => {
    expect(hint(day(3, strength(61.23, 8, { rpe: 6 })))).toEqual({ weightKg: 62.5 });
  });
  it('rät nach einer Trainingspause nicht zu mehr', () => {
    expect(hint(day(30, strength(80, 8, { rpe: 6 })))).toBeNull();
  });
});

it.each([
  ['Bankdrücken', 150], ['Kniebeugen', 150], ['Klimmzüge', 150], ['Trizeps Dips', 150], ['Beinpresse', 150],
  ['Langhantelrudern', 150], ['Romanian Deadlift', 150], ['Pull-Ups', 150], ['Schulterdrücken', 150],
  ['Bizeps Curls', 90], ['Schrägbank Curls', 90], ['Trizepsdrücken am Kabel', 90], ['Seitheben', 90],
  ['Wadenheben an der Beinpresse', 90], ['Leg Curl', 90], ['Beinstrecker', 90], ['Mein Ding', 90],
  ['Latziehen', 150], ['Hackenschmidt', 150], ['RDLs', 150], ['Glute Bridge', 150], ['Barrendips', 150], ['OHP', 150], ['Hip Thrust', 150],
  ['Stirndrücken', 90], ['French Press', 90], ['Sit-ups Schrägbank', 90], ['Bauchpresse', 90], ['Flies Schrägbank', 90], ['Straight Arm Pulldown', 90],
])('Pause bei %s: %i s', (name, sec) => expect(autoRestSec(name, 'strength')).toBe(sec));

it('Pause nach Aufwärmsätzen und anderen Übungstypen ist kürzer', () => {
  expect(autoRestSec('Bankdrücken', 'strength', 'W')).toBe(60);
  expect(autoRestSec('Bankdrücken halten', 'isometric')).toBe(90);
});

describe('Rekorde', () => {
  const bodyweight = { ...library().profile, exerciseFlags: { e5: { bodyweight: true } } };
  const pullups = (...sets: ReturnType<typeof strength>[]) =>
    library({ profile: bodyweight, workouts: [workout({ daysAgo: 7, exercises: [entry('e5', ...sets)] })] });

  it('schätzt das Maximum nur bis 10 Wiederholungen', () => {
    const lib = library({ workouts: [day(7, strength(80, 8))] });
    const before = previousBest(lib, workout(), entry('e1'))!;
    expect(recordIn([strength(80, 10)], before, 'x')).toMatchObject({ kind: 'e1rm' });
    expect(recordIn([strength(75, 20)], before, 'x')).toBeNull();
  });
  it('kennt Wiederholungsrekorde beim Körpergewicht', () => {
    const before = previousBest(pullups(strength(0, 8)), workout(), entry('e5'))!;
    expect(recordIn([strength(0, 9)], before, 'x')).toMatchObject({ kind: 'reps', value: 9 });
    expect(recordIn([strength(0, 8)], before, 'x')).toBeNull();
    expect(recordIn([strength(0, 9)], bestOf(before, [strength(0, 9)]), 'x')).toBeNull();
  });
  it('schätzt aus Zusatzgewicht kein Maximum, meldet aber mehr Zusatzgewicht', () => {
    const before = previousBest(pullups(strength(5, 5)), workout(), entry('e5'))!;
    expect(recordIn([strength(5, 10)], before, 'x')).toBeNull();
    expect(recordIn([strength(10, 3)], before, 'x')).toMatchObject({ kind: 'weight', value: 10 });
  });
  it('erkennt Klimmzüge und Dips auch ohne Markierung', () => {
    const lib = library({ workouts: [workout({ daysAgo: 7, exercises: [entry('e5', strength(5, 5), strength(0, 8))] })] });
    const before = previousBest(lib, workout(), entry('e5'))!;
    expect(recordIn([strength(5, 8)], before, 'x')).toBeNull();
    expect(recordIn([strength(0, 9)], before, 'x')).toMatchObject({ kind: 'reps' });
  });
  it('hält einen schwächeren Satz nach langen Sätzen nicht für einen Rekord', () => {
    const lib = library({ workouts: [day(7, strength(80, 12), strength(60, 8, { type: 'D' }))] });
    const before = previousBest(lib, workout(), entry('e1'))!;
    expect(recordIn([strength(80, 8)], before, 'x')).toBeNull();
    expect(recordIn([strength(80, 8)], bestOf({ ...before, e1rm: 76 }, [strength(80, 12)]), 'x')).toBeNull();
  });
  it('nimmt bei einer Wiederholung das gehobene Gewicht', () => {
    const lib = library({ workouts: [day(7, strength(100, 1))] });
    expect(recordIn([strength(90, 4)], previousBest(lib, workout(), entry('e1')), 'x')).toMatchObject({ kind: 'e1rm', value: 90 * (1 + 4 / 30) });
  });
  it('hält ein vergessenes Gewicht nicht für einen Rekord', () => {
    const lib = library({ workouts: [day(7, strength(80, 8), strength(0, 5))] });
    expect(recordIn([strength(0, 12)], previousBest(lib, workout(), entry('e1')), 'x')).toBeNull();
  });
});

describe('Aufwärmsätze', () => {
  const list = (kg: number) => warmupSets(kg, 'kg').map((s) => [s.weight, s.reps]);
  it('steigern sich bis kurz vor das Arbeitsgewicht', () => {
    expect(list(100)).toEqual([[40, 8], [60, 5], [80, 3]]);
    expect(list(82.5)).toEqual([[32.5, 8], [50, 5], [65, 3]]);
    expect(list(12)).toEqual([[5, 8]]);
    expect(list(2.5)).toEqual([]);
    expect(list(0)).toEqual([]);
  });
  it('gehen nicht unter die Stange', () => {
    expect(warmupSets(40, 'kg', 20).map((s) => s.weight)).toEqual([20, 25, 32.5]);
    expect(warmupSets(20, 'kg', 20)).toEqual([]);
  });
  it('rechnen in lbs mit glatten Pfund', () => {
    const lbs = warmupSets(100 / 2.2046226218 * 2, 'lbs').map((s) => Math.round(Number(s.weight) * 2.2046226218 * 10) / 10);
    expect(lbs).toEqual([80, 120, 160]);
  });
});

describe('Scheiben', () => {
  const kg = [25, 20, 15, 10, 5, 2.5, 1.25];
  it('je Seite, große zuerst', () => {
    expect(platesPerSide(82.5, 20, kg)).toEqual({ plates: [25, 5, 1.25], missing: 0 });
    expect(platesPerSide(140, 20, kg)).toEqual({ plates: [25, 25, 10], missing: 0 });
    expect(platesPerSide(20, 20, kg)).toEqual({ plates: [], missing: 0 });
    expect(platesPerSide(61, 20, kg)).toEqual({ plates: [20], missing: 1 });
    expect(platesPerSide(15, 20, kg)).toBeNull();
  });
  it('nutzt die eigene Ausstattung, aber keine kg-Vorgabe für lbs', () => {
    expect(equipment({ barWeight: 15, plates: [10, 20] }, 'kg')).toEqual({ bar: 15, plates: [20, 10] });
    expect(equipment({ unit: 'lbs', barWeight: 20, plates: kg }, 'lbs')).toEqual({ bar: 45, plates: [45, 35, 25, 10, 5, 2.5] });
    expect(equipment({}, 'kg')).toEqual({ bar: 20, plates: kg });
  });
});
