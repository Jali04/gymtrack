// Muskelfigur, goldene Sätze und der beste Moment nach dem Training
import { START_EXERCISES } from '../src/core/exercises';
import { bestMoment, dueMuscles, goldenSets, weekGlow, workoutGlow } from '../src/core/glow';
import type { Library, Workout, WorkoutSet } from '../src/core/types';
import { DAY, library, NOW, strength, workout } from './fixtures';

const id = (name: string) => START_EXERCISES.find((x) => x.name === name)!.id;
const BENCH = id('Bankdrücken');
const lib = (patch: Partial<Library> = {}) => library({ exercises: START_EXERCISES, ...patch });
const bench = (daysAgo: number, sets: WorkoutSet[], patch: Partial<Workout> = {}) => workout({ daysAgo, exercises: [{ exId: BENCH, sets }], ...patch });
const times = (n: number, weight = 80, reps = 8) => Array.from({ length: n }, () => strength(weight, reps));

describe('Glut', () => {
  it('ein Training: Stufen nach Sätzen, meiste zuerst, ohne Aufwärmen', () => {
    const one = workoutGlow(lib(), bench(0, times(1)));
    expect(one.chest).toBe('low');
    const four = workoutGlow(lib(), bench(0, [strength(40, 10, { type: 'W' }), ...times(4)]));
    expect(four.chest).toBe('solid');
    expect(Object.keys(four)[0]).toBe('chest');
    expect(workoutGlow(lib(), bench(0, times(6))).chest).toBe('high');
    expect(workoutGlow(lib(), bench(0, [strength(40, 10, { type: 'W' })]))).toEqual({});
  });

  it('die Woche zählt ab Montag und leuchtet über 20 Sätzen nicht stärker', () => {
    // NOW ist ein Dienstag.
    expect(weekGlow(lib({ workouts: [bench(0, times(25))] }), NOW).chest).toBe('high');
    expect(weekGlow(lib({ workouts: [bench(1, times(3))] }), NOW).chest).toBe('low');
    expect(weekGlow(lib({ workouts: [bench(3, times(10))] }), NOW)).toEqual({});
  });

  it('heute dran sind nur Hauptmuskeln der Vorlage', () => {
    const template = { id: 't', name: 'Push', exerciseIds: [BENCH] } as never;
    const due = dueMuscles(lib(), template);
    expect(due).toContain('chest');
    expect(Object.keys(workoutGlow(lib(), bench(0, times(3)))).length).toBeGreaterThan(due.length);
  });
});

describe('Goldene Sätze', () => {
  const past = bench(7, times(3));
  const entryOf = (sets: WorkoutSet[]) => ({ exId: BENCH, sets });
  const pr = (weight: number, reps: number, doneAt: number) => strength(weight, reps, { pr: true, doneAt });

  it('schwerer als je zuvor bleibt golden, geschätzt nicht', () => {
    const real = entryOf([strength(80, 8, { doneAt: 1 }), pr(82.5, 6, 2)]);
    expect(goldenSets(lib({ workouts: [past] }), workout({ exercises: [real] }), real)).toEqual([false, true]);
    const estimated = entryOf([pr(80, 10, 1)]);
    expect(goldenSets(lib({ workouts: [past] }), workout({ exercises: [estimated] }), estimated)).toEqual([false]);
  });

  it('nicht abgehakt, im Deload oder ohne Vergleich: nicht golden', () => {
    const open = entryOf([strength(90, 5, { pr: true, done: false })]);
    expect(goldenSets(lib({ workouts: [past] }), workout({ exercises: [open] }), open)).toEqual([false]);
    const done = entryOf([pr(90, 5, 1)]);
    expect(goldenSets(lib(), workout({ exercises: [done] }), done)).toEqual([false]);
    const deload = lib({ workouts: [past] });
    deload.profile = { ...deload.profile, weekStatus: { absences: [{ id: 'a', mode: 'deload', from: '2026-12-21', to: '2026-12-27' }] } } as never;
    expect(goldenSets(deload, workout({ exercises: [done] }), done)).toEqual([false]);
  });
});

describe('Bester Moment', () => {
  const moment = (now: Workout, ...earlier: Workout[]) => bestMoment(lib({ workouts: [now, ...earlier] }), now);

  it('echter Rekord mit dem Wert davor', () => {
    expect(moment(bench(0, times(1, 85, 5)), bench(7, times(1)))).toEqual({ kind: 'record', record: { name: 'Bankdrücken', kind: 'weight', value: 85 }, before: 80, more: 0 });
  });

  it('kein Rekord, aber mehr als beim letzten Mal', () => {
    const now = bench(0, times(1, 80, 9));
    expect(moment(now, bench(7, times(1, 80, 7)), bench(14, times(1, 90, 9)))).toEqual({
      kind: 'better', name: 'Bankdrücken', metric: 'reps', before: 7, now: 9, weight: 80, date: NOW - 7 * DAY,
    });
    expect(moment(bench(0, times(1, 85, 8)), bench(7, times(1, 80, 8)), bench(14, times(1, 90, 9)))).toMatchObject({ metric: 'weight', before: 80, now: 85 });
  });

  it('gleich, schwächer, zum ersten Mal oder mehr Gewicht mit viel weniger Wiederholungen: nichts', () => {
    const heavy = bench(14, times(1, 100, 10));
    expect(moment(bench(0, times(1)), bench(7, times(1)), heavy)).toBeNull();
    expect(moment(bench(0, times(1, 70, 8)), bench(7, times(1)), heavy)).toBeNull();
    expect(moment(bench(0, times(3)))).toBeNull();
    expect(moment(bench(0, times(1, 85, 2)), bench(7, times(1, 80, 10)), heavy)).toBeNull();
  });

  it('verglichen wird nicht mit einem bewusst leichteren Training', () => {
    const eased = workout({ daysAgo: 7, exercises: [{ exId: BENCH, sets: times(1, 80, 5), eased: { why: 'break', sets: 1, reps: 0.75 } }] });
    expect(moment(bench(0, times(1)), eased, bench(14, times(1)))).toBeNull();
    expect(moment(bench(0, times(1)), eased)).toBeNull();
  });
});
