import { isAssisted } from '../src/core/exercises';
import {
  change, curves, exerciseProgress, levelOf, muscleSets, musclesPerWeek, needsDeload, neglectedMuscle, recentWeeks, recordEvents, stuckExercises, weeklyGoal, weekStart, weekStreak, weightCurve,
} from '../src/core/progress';
import type { Absence, Library, Workout, WorkoutSet } from '../src/core/types';
import { summarize } from '../src/core/workout';
import { DAY, library, NOW, strength, workout } from './fixtures';

// NOW ist Dienstag, der 22.12.2026.
const bench = { id: 'e1', name: 'Bankdrücken', category: 'Brust' };
const squat = { id: 'e2', name: 'Kniebeugen', category: 'Beine' };
const pullup = { id: 'k', name: 'Klimmzüge', category: 'Rücken' };
const plank = { id: 'p', name: 'Plank', category: 'Core' };
const run = { id: 'l', name: 'Laufen', category: 'Cardio' };
const machine = { id: 'u', name: 'Klimmzug mit Unterstützung', category: 'Rücken' };
const exercises = [bench, squat, pullup, plank, run, machine];

const log = (daysAgo: number, exId: string, sets: WorkoutSet[], extra = {}): Workout =>
  workout({ id: `${exId}-${daysAgo}`, daysAgo, exercises: [{ exId, sets, ...extra }] });
const lib = (workouts: Workout[], absences: Absence[] = [], settings: Library['profile']['settings'] = {}): Library => {
  const base = library({ exercises, workouts });
  return { ...base, profile: { ...base.profile, weekStatus: { absences }, settings, exerciseFlags: { p: { type: 'isometric' } } } };
};
const away = (mode: Absence['mode'], from: string, to: string | null): Absence => ({ id: from, mode, from, to });
const curve = (l: Library, id: string) => curves(l).find((c) => c.exId === id);

describe('Wochen', () => {
  it('zählt Trainings, Sätze und Mobility je Kalenderwoche', () => {
    const l = lib([log(0, 'e1', [strength(40, 8, { type: 'W' }), strength(80, 8)]), log(1, 'e1', [strength(80, 8)]), log(2, 'e2', [strength(100, 5)])]);
    const weeks = recentWeeks(l, NOW, 3);
    expect(weeks.map((w) => [w.workouts, w.sets])).toEqual([[0, 0], [1, 1], [2, 2]]);
    expect(weeks[2].start).toBe(weekStart(NOW));
  });

  it('Ziel: Einstellung der Web-App, sonst 3', () => {
    expect(weeklyGoal(lib([]))).toBe(3);
    expect(weeklyGoal(lib([], [], { weeklyGoal: 5 }))).toBe(5);
    expect(weeklyGoal(lib([], [], { weeklyGoal: 99 }))).toBe(14);
    expect(weeklyGoal(lib([], [], { weeklyGoal: 'x' as never }))).toBe(3);
  });

  it('die Serie übersteht Urlaub und die laufende Woche', () => {
    const goal = { weeklyGoal: 1 };
    const l = [log(8, 'e1', [strength(80, 8)]), log(22, 'e1', [strength(80, 8)]), log(29, 'e1', [strength(80, 8)])];
    // Vor zwei Wochen war Urlaub: Diese Woche fehlt, bricht aber nichts ab.
    expect(weekStreak(lib(l, [away('vacation', '2026-12-07', '2026-12-13')], goal), NOW)).toBe(3);
    expect(weekStreak(lib(l, [], goal), NOW)).toBe(1);
    expect(weekStreak(lib([log(0, 'e1', [strength(80, 8)]), ...l], [], goal), NOW)).toBe(2);
    expect(weekStreak(lib([]), NOW)).toBe(0);
  });

  it('Pause: Urlaub ab drei Tagen, krank ab dem ersten', () => {
    const paused = (mode: Absence['mode'], to: string) => recentWeeks(lib([], [away(mode, '2026-12-14', to)]), NOW, 2)[0].paused;
    expect(paused('vacation', '2026-12-15')).toBe(false);
    expect(paused('vacation', '2026-12-16')).toBe(true);
    expect(paused('sick', '2026-12-14')).toBe(true);
  });
});

describe('Kurven', () => {
  it('ein Punkt je Training mit dem geschätzten Maximum, ohne Aufwärmsätze', () => {
    const c = curve(lib([log(1, 'e1', [strength(200, 1, { type: 'W' }), strength(80, 1), strength(75, 6)]), log(8, 'e1', [strength(70, 1)])]), 'e1')!;
    expect(c.metric).toBe('e1rm');
    expect(c.points.map((p) => p.value)).toEqual([70, 90]);
  });

  it('bei langen Sätzen zählt Gewicht mal Wiederholungen', () => {
    expect(curve(lib([log(1, 'e1', [strength(50, 15)]), log(8, 'e1', [strength(50, 12)])]), 'e1')).toMatchObject({ metric: 'load', points: [{ value: 600 }, { value: 750 }] });
  });

  it('schwerstes Gewicht als zweite Kurve, aber nicht, wo die erste es schon zeigt', () => {
    const l = lib([log(1, 'e1', [strength(200, 1, { type: 'W' }), strength(80, 3), strength(70, 10)]), log(8, 'e1', [strength(75, 8)]), log(1, 'k', [strength(10, 5)])]);
    expect(weightCurve(curve(l, 'e1')!)).toMatchObject({ metric: 'weight', points: [{ value: 75 }, { value: 80 }] });
    expect(weightCurve(curve(l, 'k')!)).toBeNull();
  });

  it('Körpergewicht: Wiederholungen, mit Zusatzgewicht das Gewicht', () => {
    expect(curve(lib([log(1, 'k', [strength(0, 9), strength(0, 7)])]), 'k')).toMatchObject({ metric: 'reps', points: [{ value: 9 }] });
    expect(curve(lib([log(1, 'k', [strength(10, 5)]), log(3, 'k', [strength(5, 5)])]), 'k')).toMatchObject({ metric: 'added', points: [{ value: 5 }, { value: 10 }] });
  });

  it('Halten und Laufen', () => {
    const l = lib([log(1, 'p', [{ secs: 60 }, { secs: 75 }]), log(2, 'l', [{ km: 5, time: '25:00' }, { km: 1, time: '6:00' }])]);
    expect(curve(l, 'p')).toMatchObject({ metric: 'secs', points: [{ value: 75 }] });
    expect(curve(l, 'l')).toMatchObject({ metric: 'km', points: [{ value: 6 }] });
    expect(exerciseProgress(l, 'l').bests).toMatchObject([{ kind: 'km', value: 5 }, { kind: 'pace', value: 300 }, { kind: 'minutes', value: 25 }]);
  });

  it('mit Unterstützung gibt es keine Bewertung, das Training steht trotzdem da', () => {
    const l = lib([log(1, 'u', [strength(30, 8)])]);
    expect(curve(l, 'u')).toBeUndefined();
    expect(exerciseProgress(l, 'u')).toMatchObject({ curve: null, bests: [], done: [{ workout: { id: 'u-1' } }] });
  });

  it('leichtere Trainings sind markiert und zählen nicht für die Veränderung', () => {
    const l = lib([
      log(1, 'e1', [strength(60, 1)], { eased: { weight: 0.75, sets: 0.6, why: 'break' } }),
      ...[88, 95, 87, 80, 70, 81].map((kg, i) => log(20 + i, 'e1', [strength(kg, 1)])),
    ]);
    const { metric, points } = curve(l, 'e1')!;
    expect(points.map((p) => p.eased)).toEqual([false, false, false, false, false, false, true]);
    // Mittlerer Wert der ersten drei (80) gegen den der letzten drei (88)
    expect(change(metric, points)).toBeCloseTo(10);
    expect(change(metric, points.slice(1))).toBeNull();
    expect(change('added', points)).toBeNull();
    expect(change('weight', points)).toBeNull();
  });

  it('zweimal dieselbe Übung im Training ergibt einen Punkt', () => {
    const twice = workout({ daysAgo: 1, exercises: [{ exId: 'e1', sets: [strength(80, 1)] }, { exId: 'e1', sets: [strength(90, 1)] }] });
    expect(curve(lib([twice]), 'e1')!.points.map((p) => p.value)).toEqual([90]);
  });

  it('wer jetzt lange Sätze macht, bekommt die passende Messgröße', () => {
    const l = lib([...[30, 32, 34, 36, 38, 40, 42].map((d) => log(d, 'e1', [strength(100, 5)])), ...[1, 3, 5].map((d) => log(d, 'e1', [strength(60, 15)]))]);
    expect(curve(l, 'e1')!.metric).toBe('load');
  });

  it('gelöschte und archivierte Übungen haben keine Kurve', () => {
    const l = lib([log(1, 'weg', [strength(80, 5)]), log(1, 'e1', [strength(80, 5)])]);
    l.profile.exerciseFlags = { e1: { archived: true } };
    expect(curves(l)).toEqual([]);
  });

  it('nach einem Wechsel des Typs zählen nur passende Trainings', () => {
    const l = lib([log(1, 'p', [{ secs: 60 }], { exType: 'isometric' }), log(5, 'p', [strength(0, 20)], { exType: 'strength' })]);
    expect(curve(l, 'p')!.points).toHaveLength(1);
  });
});

describe('Rekorde', () => {
  it('Bestwerte stehen mit dem Tag, an dem sie zum ersten Mal gelangen', () => {
    const l = lib([log(1, 'e1', [strength(80, 5)]), log(9, 'e1', [strength(80, 5), strength(70, 8)])]);
    expect(exerciseProgress(l, 'e1').bests).toMatchObject([{ kind: 'weight', value: 80, time: NOW - 9 * DAY }, { kind: 'e1rm', set: { weight: 80, reps: 5 } }]);
  });

  it('jede Verbesserung einmal, nie der erste Wert und nie ein Gleichstand', () => {
    const l = lib([
      log(1, 'e1', [strength(85, 5)]), log(5, 'e1', [strength(80, 5)]), log(9, 'e1', [strength(80, 5)]),
      log(2, 'k', [strength(0, 10)]), log(6, 'k', [strength(0, 8)]), log(1, 'u', [strength(50, 8)]), log(4, 'u', [strength(30, 8)]),
    ]);
    expect(recordEvents(l)).toMatchObject([{ exId: 'e1', kind: 'weight', value: 85, before: 80 }, { exId: 'k', kind: 'reps', value: 10, before: 8 }]);
  });

  it('zweimal dieselbe Übung im Training zählt als einmal', () => {
    const twice = workout({ id: 't', daysAgo: 2, exercises: [{ exId: 'e1', sets: [strength(80, 5)] }, { exId: 'e1', sets: [strength(90, 5)] }] });
    expect(recordEvents(lib([twice]))).toEqual([]);
    expect(recordEvents(lib([twice, log(5, 'e1', [strength(70, 5)])]))).toMatchObject([{ value: 90, before: 70 }]);
  });

  it('gelöschte Übungen behalten ihren Namen', () => {
    const l = lib([log(1, 'weg', [strength(85, 5)], { exName: 'Schrägbank' }), log(5, 'weg', [strength(80, 5)], { exName: 'Schrägbank' })]);
    expect(recordEvents(l)).toMatchObject([{ name: 'Schrägbank' }]);
  });

  it('dieselben Rekorde wie in der Zusammenfassung nach dem Training', () => {
    const all = [[12, 60, 8], [10, 60, 10], [8, 62.5, 6], [6, 62.5, 12], [4, 62.5, 9], [2, 65, 3]].map(([ago, kg, reps]) => log(ago, 'e1', [strength(kg, reps)]));
    const l = lib(all);
    const summaries = all.flatMap((w) => summarize(l, w).records.map((r) => [w.id, r.kind, r.value])).reverse();
    expect(recordEvents(l).map((r) => [r.workoutId, r.kind, r.value])).toEqual(summaries);
    expect(summaries.length).toBeGreaterThan(1);
  });
});

describe('Muskeln', () => {
  it('Nebenmuskeln zählen halb, Planks zählen als Bauch, Aufwärmsätze nicht', () => {
    const sets = muscleSets(lib([]), [log(1, 'e1', [strength(40, 8, { type: 'W' }), strength(80, 8), strength(80, 8)]), log(1, 'p', [{ secs: 60 }])]);
    expect(sets).toMatchObject({ chest: 2, triceps: 1, abs: 1 });
  });

  it('freie und gelöschte Übungen zählen über den Namen', () => {
    const w = workout({ exercises: [{ isCustom: true, customName: 'Bankdrücken eng', sets: [strength(50, 8)] }, { exId: 'weg', exName: 'Kniebeugen', sets: [strength(50, 8)] }] });
    expect(muscleSets(lib([]), [w])).toMatchObject({ chest: 1, quads: 1 });
  });

  it('Schnitt normaler Wochen, ohne Urlaub und Deload', () => {
    const sets = (n: number) => Array.from({ length: n }, () => strength(80, 8));
    const l = [log(0, 'e1', sets(1)), log(8, 'e1', sets(10)), log(15, 'e1', sets(2)), log(22, 'e1', sets(6))];
    const chest = (x: Library) => {
      const { weeks, groups } = musclesPerWeek(x, NOW);
      return [weeks, groups.find((g) => g.id === 'chest')!.sets];
    };
    expect(chest(lib(l))).toEqual([3, 6]);
    expect(chest(lib(l, [away('deload', '2026-12-07', '2026-12-13')]))).toEqual([2, 8]);
    // Zu wenig Verlauf: Dann gilt die laufende Woche.
    expect(chest(lib(l.slice(0, 2)))).toEqual([0, 1]);
    expect(musclesPerWeek(lib([]), NOW).groups).toHaveLength(16);
  });

  it('Wochen ohne Training, die angefangene erste und kaputte Zeiten zählen nicht', () => {
    const sets = (n: number) => Array.from({ length: n }, () => strength(80, 8));
    // Vor 31 Tagen war Samstag.
    const l = [log(8 + 14, 'e1', sets(10)), log(15 + 14, 'e1', sets(10)), log(31, 'e1', sets(1))];
    const broken = workout({ id: 'null', exercises: [] });
    const { weeks, groups } = musclesPerWeek(lib([...l, { ...broken, startTime: 0, date: 0 }]), NOW);
    expect([weeks, groups[0].sets]).toEqual([2, 10]);
  });

  it('Stufen', () => {
    expect([0, 4.5, 5, 9.5, 10, 20, 20.5].map(levelOf)).toEqual(['none', 'low', 'solid', 'solid', 'high', 'high', 'veryHigh']);
  });
});

describe('Hinweise', () => {
  const steady = (exId: string, days: number[], kg: (i: number) => number) => days.map((ago, i) => log(ago, exId, [strength(kg(i), 5)]));

  it('kein neuer Bestwert in vier Wochen und vier Trainings', () => {
    const days = [36, 29, 22, 15, 8, 1];
    expect(stuckExercises(lib(steady('e1', days, () => 80)), NOW)).toEqual([{ exId: 'e1', workouts: 5, weeks: 5 }]);
    expect(stuckExercises(lib(steady('e1', days, (i) => 80 + i)), NOW)).toEqual([]);
    expect(stuckExercises(lib(steady('e1', days.slice(2), () => 80)), NOW)).toEqual([]);
  });

  it('nach einer Pause beginnt die Zählung neu', () => {
    expect(stuckExercises(lib(steady('e1', [60, 53, 46, 39, 20, 13, 6, 1], () => 80)), NOW)).toEqual([]);
  });

  it('auch mehr Gewicht oder mehr Wiederholungen sind Fortschritt', () => {
    const days = [36, 29, 22, 15, 8, 1];
    const stuck = (sets: [number, number][], id = 'e1') => stuckExercises(lib(days.map((ago, i) => log(ago, id, [strength(...sets[i])]))), NOW).length;
    expect(stuck([[80, 10], [80, 10], [80, 10], [82.5, 8], [82.5, 8], [82.5, 8]])).toBe(0);
    expect(stuck([[80, 10], [80, 10], [80, 10], [80, 11], [80, 12], [80, 12]])).toBe(0);
    expect(stuck([[10, 5], [10, 5], [10, 6], [10, 7], [10, 8], [10, 8]], 'k')).toBe(0);
    expect(stuck([[10, 5], [10, 5], [10, 5], [5, 5], [10, 5], [10, 5]], 'k')).toBe(1);
  });

  it('der Wechsel zu Zusatzgewicht ist Fortschritt und steht in der Kurve', () => {
    const l = lib([...[40, 33, 26, 19, 12].map((d) => log(d, 'k', [strength(0, 10)])), log(8, 'k', [strength(10, 5)]), log(1, 'k', [strength(10, 5)])]);
    expect(stuckExercises(l, NOW)).toEqual([]);
    expect(curve(l, 'k')).toMatchObject({ metric: 'added', points: [{ value: 10 }, { value: 10 }] });
    // Einmal das Gewicht vergessen: Die Kurve bleibt beim Gewicht.
    expect(curve(lib([log(9, 'e1', [strength(0, 8)]), log(1, 'e1', [strength(80, 1)])]), 'e1')).toMatchObject({ metric: 'e1rm', points: [{ value: 80 }] });
  });

  it('eine wieder aufgenommene Übung beginnt neu, auch wenn man sonst weiter trainiert hat', () => {
    const other = steady('e2', [70, 60, 50, 40, 30, 20, 10, 2], (i) => 100 + i);
    expect(stuckExercises(lib([...steady('e1', [75, 70, 12, 8, 4, 1], () => 80), ...other]), NOW)).toEqual([]);
  });

  it('kein Hinweis, solange jemand krank ist oder gerade zurückkommt', () => {
    const l = steady('e1', [36, 29, 22, 15, 8, 1], () => 80);
    expect(stuckExercises(lib(l, [away('sick', '2026-12-22', null)]), NOW)).toEqual([]);
    const claude = lib(l);
    claude.profile.weekStatus = { comeback: { status: 'active', startedAt: NOW - 2 * DAY } };
    expect(stuckExercises(claude, NOW)).toEqual([]);
  });

  it('kein zweiter Deload gleich nach dem ersten oder nach einer Krankheit', () => {
    const drop = (i: number) => (i < 3 ? 100 : 90);
    const days = [29, 22, 17, 10, 8];
    const both = [...steady('e1', days, drop), ...steady('e2', days, drop)];
    expect(needsDeload(lib(both), NOW)).toBe(true);
    expect(needsDeload(lib(both, [away('deload', '2026-12-15', '2026-12-21')]), NOW)).toBe(false);
    expect(needsDeload(lib(both, [away('sick', '2026-12-15', '2026-12-19')]), NOW)).toBe(false);
  });

  it('andere Wiederholungen sind kein Leistungsabfall', () => {
    const days = [22, 15, 10, 5, 1];
    const both = ['e1', 'e2'].flatMap((id) => days.map((ago, i) => log(ago, id, [i < 3 ? strength(100, 5) : strength(80, 12)])));
    expect(needsDeload(lib(both), NOW)).toBe(false);
  });

  it('Deload erst, wenn zwei Übungen zweimal deutlich schwächer waren', () => {
    const drop = (i: number) => (i < 3 ? 100 : 90);
    const days = [22, 15, 10, 5, 1];
    const both = [...steady('e1', days, drop), ...steady('e2', days, drop)];
    expect(needsDeload(lib(both), NOW)).toBe(true);
    expect(needsDeload(lib(steady('e1', days, drop)), NOW)).toBe(false);
    expect(needsDeload(lib(both, [away('deload', '2026-12-21', null)]), NOW)).toBe(false);
    expect(needsDeload(lib([]), NOW)).toBe(false);
  });
});

describe('vergessener Muskel', () => {
  const weeks = [8, 15, 22, 29, 36];
  // Drücken und Klimmzüge viel, Beine nie
  const push = (sets: number) => weeks.flatMap((d) => [log(d, 'e1', Array.from({ length: sets }, () => strength(80, 8)))]);
  const find = (l: Library) => neglectedMuscle(l, NOW, musclesPerWeek(l, NOW));
  it('nennt den großen Muskel mit den wenigsten Sätzen', () => {
    expect(find(lib(push(9)))).toMatchObject({ sets: 0, most: { id: 'chest', sets: 9 } });
    expect(find(lib(push(7)))).toBeNull();
  });
  it('schweigt bei wenig Wochen, Krankheit und unbekannten Übungen', () => {
    expect(find(lib(push(9).slice(0, 2)))).toBeNull();
    expect(find(lib(push(9), [away('sick', '2026-12-22', null)]))).toBeNull();
    const unknown = weeks.map((d) => workout({ daysAgo: d, exercises: [{ isCustom: true, customName: 'Xyz', sets: Array.from({ length: 4 }, () => strength(20, 8)) }] }));
    expect(find(lib([...push(9), ...unknown]))).toBeNull();
  });
});

it('eine gestützte Brust ist keine Hilfe beim Gewicht, eine Klimmzughilfe schon', () => {
  const assisted = (name: string) => isAssisted(library(), { isCustom: true, customName: name, sets: [] });
  expect(['Rudern mit Brustunterstützung', 'Brust-unterstütztes Rudern'].map(assisted)).toEqual([false, false]);
  expect(['Klimmzug mit Unterstützung', 'Unterstützte Dips', 'Assisted Pull-up'].map(assisted)).toEqual([true, true, true]);
});
