// Deine Wochen und das Bild zum Teilen
import { START_EXERCISES } from '../src/core/exercises';
import { hasWeight, shareMoment } from '../src/core/share-image';
import type { Absence, Workout } from '../src/core/types';
import { filmWeeks, isReturn, possibleWeeks } from '../src/core/weeks';
import { library, NOW, strength, workout } from './fixtures';

// NOW ist Dienstag, der 22.12.2026.
const BENCH = START_EXERCISES.find((x) => x.name === 'Bankdrücken')!.id;
const bench = (daysAgo: number, weight = 80, extra = {}): Workout => workout({ id: `b${daysAgo}`, daysAgo, exercises: [{ exId: BENCH, sets: [strength(weight, 8)], ...extra }] });
const away = (mode: Absence['mode'], from: string, to: string): Absence => ({ id: from, mode, from, to });
const lib = (workouts: Workout[], absences: Absence[] = []) => {
  const l = library({ exercises: START_EXERCISES, workouts });
  return { ...l, profile: { ...l.profile, weekStatus: { absences } } };
};
const sum = (...args: Parameters<typeof lib>) => possibleWeeks(filmWeeks(lib(...args), NOW));

describe('Deine Wochen', () => {
  it('höchstens zwölf, erst ab dem ersten Training, mit Glut und Pausen', () => {
    expect(filmWeeks(lib([]), NOW)).toEqual([]);
    expect(filmWeeks(lib([bench(300)]), NOW)).toHaveLength(12);
    const weeks = filmWeeks(lib([bench(22), bench(0)], [away('vacation', '2026-12-07', '2026-12-13')]), NOW);
    expect(weeks.map((w) => [w.workouts, w.away])).toEqual([[1, null], [0, 'vacation'], [0, null], [1, null]]);
    expect(weeks[0].glows.chest).toBe('low');
    expect(weeks[1].glows).toEqual({});
  });

  it('mögliche Wochen: Pausen zählen nirgends, die laufende erst mit Training', () => {
    expect(sum([bench(22), bench(8)])).toEqual({ trained: 2, possible: 3 });
    expect(sum([bench(22), bench(8), bench(0)])).toEqual({ trained: 3, possible: 4 });
    expect(sum([bench(22), bench(8)], [away('sick', '2026-12-14', '2026-12-14')])).toEqual({ trained: 1, possible: 2 });
    expect(sum([bench(0)])).toBeNull();
    // Lange nichts eingetragen: kein „0 von 11“.
    expect(sum([bench(200)])).toBeNull();
  });

  it('wieder da: erstes Training nach zwei Wochen, nicht das zweite und nicht das allererste', () => {
    const [now, old] = [bench(0), bench(14)];
    expect(isReturn(lib([now, old]), now)).toBe(true);
    expect(isReturn(lib([now, bench(2), old]), now)).toBe(false);
    expect(isReturn(lib([now, bench(13)]), now)).toBe(false);
    // Kalendertage: Die Uhrzeit spielt keine Rolle.
    const later = { ...old, startTime: old.startTime + 3 * 3_600_000 };
    expect(isReturn(lib([now, later]), now)).toBe(true);
    expect(isReturn(lib([now]), now)).toBe(false);
  });
});

describe('Bild zum Teilen', () => {
  it('zeigt den besten Moment, aber nicht krank, im Deload oder bewusst leichter', () => {
    const now = bench(0, 85);
    const moment = shareMoment(lib([now, bench(7)]), now);
    expect(moment).toMatchObject({ kind: 'record' });
    expect(hasWeight(moment)).toBe(true);
    expect(hasWeight(null)).toBe(false);
    expect(shareMoment(lib([now, bench(7)], [away('sick', '2026-12-22', '2026-12-22')]), now)).toBeNull();
    expect(shareMoment(lib([now, bench(7)], [away('deload', '2026-12-21', '2026-12-27')]), now)).toBeNull();
    const eased = bench(0, 85, { eased: { why: 'break', sets: 1, reps: 1 } });
    expect(shareMoment(lib([eased, bench(7)]), eased)).toBeNull();
    // Trotzdem mit voller Last: im Deload eine bewusste Wahl, nach einer Pause bleibt es ruhig.
    const full = bench(0, 85, { eased: false });
    expect(shareMoment(lib([full, bench(7)], [away('deload', '2026-12-21', '2026-12-27')]), full)).toMatchObject({ kind: 'record' });
    expect(shareMoment(lib([full, bench(20)]), full)).toBeNull();
  });

  it('feiert nach einer Pause auch beim Laufen nichts', () => {
    const RUN = START_EXERCISES.find((x) => x.name === 'Laufen')!.id;
    const run = (daysAgo: number, km: number): Workout => workout({ id: `r${daysAgo}`, daysAgo, exercises: [{ exId: RUN, sets: [{ type: 'N', km, time: '30:00', done: true }] }] });
    const now = run(0, 5.3);
    expect(shareMoment(lib([now, run(3, 5)]), now)).toMatchObject({ kind: 'better', metric: 'km' });
    expect(shareMoment(lib([now, run(15, 5)]), now)).toBeNull();
  });
});
