// Muskelfigur, goldene Sätze und der beste Moment nach dem Training
import { START_EXERCISES } from '../src/core/exercises';
import { averageGlow, bestMoment, dueMuscles, goldenSets, weekGlow, workoutGlow } from '../src/core/glow';
import { musclesPerWeek } from '../src/core/progress';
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

  it('der Schnitt hat dieselben Stufen wie die Woche', () => {
    const l = lib({ workouts: [bench(0, times(25))] });
    const glow = averageGlow(musclesPerWeek(l, NOW));
    expect(glow).toEqual(weekGlow(l, NOW));
    expect(glow.chest).toBe('high');
    expect(glow.calves).toBeUndefined();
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

  it('im Wiedereinstieg golden, sobald diese Übung wieder normal läuft', () => {
    const l = lib({ workouts: [bench(25, times(1)), bench(9, times(1, 60)), bench(5, times(1, 70))] });
    const record = entryOf([pr(85, 5, 1)]);
    const other = { exId: id('Kniebeugen'), sets: [strength(60, 8)], eased: { why: 'break' as const, weight: 0.75, sets: 0.6 } };
    expect(goldenSets(l, workout({ exercises: [record, other] }), record)).toEqual([true]);
    const eased = { ...record, eased: other.eased };
    expect(goldenSets(l, workout({ exercises: [eased, other] }), eased)).toEqual([false]);
  });
});

describe('Bester Moment', () => {
  const moment = (now: Workout, ...earlier: Workout[]) => bestMoment(lib({ workouts: [now, ...earlier] }), now);

  it('echter Rekord mit dem Wert davor', () => {
    expect(moment(bench(0, times(1, 85, 5)), bench(7, times(1)))).toEqual({ kind: 'record', record: { name: 'Bankdrücken', kind: 'weight', value: 85 }, before: 80, more: 0, added: false });
  });

  it('kein Rekord, aber mehr als beim letzten Mal', () => {
    const now = bench(0, times(1, 80, 9));
    expect(moment(now, bench(7, times(1, 80, 7)), bench(14, times(1, 90, 9)))).toEqual({
      kind: 'better', name: 'Bankdrücken', metric: 'reps', before: 7, now: 9, weight: 80, date: NOW - 7 * DAY, added: false,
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

  it('ein schwerer Tag misst sich am letzten schweren, nicht am leichten dazwischen', () => {
    const heavy = (daysAgo: number, weight: number) => bench(daysAgo, times(1, weight, 5), { templateId: 'heavy' });
    const light = bench(3, times(1, 80, 10), { templateId: 'light' });
    const old = bench(21, times(1, 110, 5));
    expect(moment(heavy(0, 100), light, heavy(7, 100), old)).toBeNull();
    expect(moment(heavy(0, 105), light, heavy(7, 100), old)).toMatchObject({ metric: 'weight', before: 100, now: 105 });
  });

  it('Kilometer: höchstens 10 % weiter als der längste Lauf der letzten 30 Tage, nach dem Deload nicht verglichen', () => {
    const RUN = id('Laufen');
    const run = (daysAgo: number, km: number) => workout({ daysAgo, exercises: [{ exId: RUN, sets: [{ km, secs: 1800, done: true }] }] });
    expect(moment(run(0, 5.4), run(3, 5))).toMatchObject({ metric: 'km', before: 5, now: 5.4 });
    expect(moment(run(0, 8), run(3, 3))).toBeNull();
    expect(moment(run(0, 8), run(3, 3), run(10, 7.9))).toMatchObject({ metric: 'km', before: 3, now: 8 });
    expect(moment(run(0, 5.4), run(40, 5))).toBeNull();
    const now = run(0, 5.4);
    const deload = lib({ workouts: [now, run(7, 5)] });
    deload.profile = { ...deload.profile, weekStatus: { absences: [{ id: 'a', mode: 'deload', from: '2026-12-10', to: '2026-12-20' }] } } as never;
    expect(bestMoment(deload, now)).toBeNull();
  });

  it('auf eine Seite umgestellt: kein Vergleich, kein Rekord', () => {
    const now = bench(0, times(1, 100, 8), { exercises: [{ exId: BENCH, sets: times(1, 100, 8) }] });
    const past = workout({ daysAgo: 7, exercises: [{ exId: BENCH, unilateral: true, sets: times(1, 40, 8) }] });
    expect(moment(now, past)).toBeNull();
    // Verglichen wird mit demselben Trainingstag, auch wenn dazwischen schon beide Seiten eingetragen sind.
    const day = (daysAgo: number, templateId: string, weight: number, unilateral?: true) =>
      workout({ daysAgo, templateId, exercises: [{ exId: BENCH, ...(unilateral && { unilateral }), sets: times(1, weight) }] });
    expect(moment(day(0, 'a', 80), day(3, 'b', 85), day(7, 'a', 40, true))).toBeNull();
    // Die Web-App vermerkt keine Seiten: Dann bleibt ein Rekord ein Rekord.
    const flagged = lib({ workouts: [now, bench(7, times(1))] });
    flagged.profile = { ...flagged.profile, exerciseFlags: { [BENCH]: { unilateral: true } } } as never;
    expect(bestMoment(flagged, now)).toMatchObject({ kind: 'record', before: 80 });
  });

  it('dieselbe Übung zweimal im Training zählt als eine', () => {
    const twice = (daysAgo: number) => workout({ daysAgo, exercises: [{ exId: BENCH, sets: times(1, 80, 5) }, { exId: BENCH, sets: times(1, 100, 5) }] });
    expect(moment(twice(0), twice(7))).toBeNull();
    const now = workout({ exercises: [{ exId: BENCH, sets: times(1, 105, 5) }, { exId: BENCH, sets: times(1, 110, 5) }] });
    expect(moment(now, twice(7))).toMatchObject({ kind: 'record', before: 100, more: 0 });
  });

  it('Halten: länger oder mit mehr Gewicht bei gleicher Zeit', () => {
    const PLANK = 'plank';
    const exercises = [{ id: PLANK, name: 'Unterarmstütz', category: 'Statische Übung' }];
    const flagged = library({ exercises });
    flagged.profile = { ...flagged.profile, exerciseFlags: { [PLANK]: { type: 'isometric' } } } as never;
    const held = (now: Workout, past: Workout) => bestMoment({ ...flagged, workouts: [now, past] }, now);
    const hold = (daysAgo: number, secs: number, weight?: number) => workout({ daysAgo, exercises: [{ exId: PLANK, sets: [{ secs, ...(weight && { weight }), done: true }] }] });
    expect(held(hold(0, 60), hold(7, 45))).toMatchObject({ metric: 'secs', before: 45, now: 60 });
    expect(held(hold(0, 60, 15), hold(7, 60, 10))).toMatchObject({ metric: 'weight', before: 10, now: 15 });
    expect(held(hold(0, 30, 15), hold(7, 60, 10))).toBeNull();
  });
});
