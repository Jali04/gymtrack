import { activeMs, idleSince, isPaused, isRun, metersBetween, newHealthRuns, newRun, pauseRun, resumeRun, routeOf, runPace, runWorkout, trackOf, type Point } from '../src/core/run';
import { thisWeek } from '../src/core/workout';
import { averageSteps, lastDays, mergeSteps } from '../src/core/steps';
import { distanceText, healthId, healthRows, runDetails } from '../src/features/run';
import { DAY, library, NOW, strength, workout } from './fixtures';

/** Ein Grad nach Norden sind gut 111 km. */
const NORTH = 1 / 111_195;
/** Geradeaus nach Norden, ein Punkt je Sekunde */
const straight = (from: number, seconds: number, speed: number, start = 0, accuracy = 5): Point[] =>
  Array.from({ length: seconds + 1 }, (_, i) => [from + i * 1000, 48 + (start + i * speed) * NORTH, 16, accuracy]);

const run = newRun(NOW);

describe('Strecke', () => {
  test('misst geradeaus auf wenige Meter genau', () => {
    const { meters, splits, lines } = trackOf(run, straight(NOW, 1000, 3));
    expect(Math.abs(meters - 3000)).toBeLessThan(15);
    // 3 m/s sind 333 Sekunden je Kilometer.
    expect(splits.slice(0, 2)).toEqual([333, 333]);
    expect(lines).toHaveLength(1);
  });

  test('stehen mit wanderndem GPS ergibt keine Strecke', () => {
    const still: Point[] = Array.from({ length: 600 }, (_, i) => [NOW + i * 1000, 48 + Math.sin(i) * 4 * NORTH, 16 + Math.cos(i * 1.7) * 4 * NORTH, 8]);
    expect(trackOf(run, still).meters).toBe(0);
  });

  test('auch 20 m Streuung im Stehen ergibt keine Strecke', () => {
    const still: Point[] = Array.from({ length: 1500 }, (_, i) => [NOW + i * 1000, 48 + Math.sin(i * 0.3) * 10 * NORTH, 16, 20]);
    expect(trackOf(run, still).meters).toBe(0);
  });

  test('ein falscher erster Punkt zählt nicht', () => {
    const points = straight(NOW, 400, 3);
    points[0] = [NOW, 48 + 1500 * NORTH, 16, 20];
    expect(Math.abs(trackOf(run, points).meters - 1190)).toBeLessThan(20);
  });

  test('eine Autofahrt zählt nicht, auch nicht beim Halt danach', () => {
    const drive = straight(NOW + 300_000, 300, 20, 900);
    const points = [...straight(NOW, 299, 3), ...drive, ...straight(NOW + 601_000, 60, 0, 6900)];
    expect(trackOf(run, points).meters).toBeLessThan(1010);
  });

  test('ungenaue Punkte und Sprünge zählen nicht, danach geht es weiter', () => {
    const points = straight(NOW, 100, 3);
    points[50] = [NOW + 50_000, 48.01, 16, 5];
    points[60] = [NOW + 60_000, 48.002, 16, 80];
    expect(Math.abs(trackOf(run, points).meters - 300)).toBeLessThan(15);
  });

  test('alte Punkte von vor dem Start zählen nicht', () => {
    expect(trackOf(run, [[NOW - 60_000, 47, 16, 5], ...straight(NOW, 100, 3)]).meters).toBeLessThan(310);
  });

  test('in der Pause zählen weder Zeit noch Weg, auch nicht der Sprung danach', () => {
    const second = NOW + 400_000;
    const paused = resumeRun(pauseRun(run, NOW + 200_000), second);
    const points = [...straight(NOW, 300, 3), ...straight(second, 200, 3, 5000)];
    const track = trackOf(paused, points);
    expect(Math.abs(track.meters - 1200)).toBeLessThan(25);
    expect(track.lines).toHaveLength(2);
    // Der erste Kilometer reicht über die Pause: 333 gelaufene Sekunden.
    expect(Math.abs(track.splits[0] - 337)).toBeLessThan(6);
    expect(activeMs(paused, second + 200_000)).toBe(400_000);
  });

  test('leere Läufe', () => {
    expect(trackOf(run, [])).toMatchObject({ meters: 0, splits: [], movedAt: NOW, lines: [] });
    expect(routeOf(trackOf(run, []))).toBeNull();
    expect(runPace(50, 20)).toBe('');
    expect(runPace(1000, 330)).toBe('5:30');
  });

  test('Abstand nach Osten schrumpft mit der Breite', () => {
    expect(metersBetween([0, 60, 16, 5], [0, 60, 16.001, 5]) / metersBetween([0, 0, 16, 5], [0, 0, 16.001, 5])).toBeCloseTo(0.5, 2);
  });

  test('die gespeicherte Strecke bleibt klein, Anfang und Ende stimmen', () => {
    const track = trackOf(run, straight(NOW, 7200, 11 / 3.6 * 3));
    const route = routeOf(track)!;
    expect(route.lines[0].length).toBeLessThanOrEqual(801);
    expect(route.lines[0].at(-1)![0]).toBeCloseTo(track.lines[0].at(-1)![1], 4);
  });
});

test('nach 20 Minuten ohne Bewegung gilt der Lauf ab der letzten Bewegung als pausiert', () => {
  const track = trackOf(run, straight(NOW, 300, 3));
  expect(idleSince(run, track, NOW + 10 * 60_000)).toBeNull();
  const since = idleSince(run, trackOf(run, [...straight(NOW, 300, 3), ...straight(NOW + 301_000, 1500, 0, 900)]), NOW + 40 * 60_000)!;
  expect(since).toBe(track.movedAt);
  const paused = pauseRun(run, since);
  expect(isPaused(paused)).toBe(true);
  expect(idleSince(paused, track, NOW + 90 * 60_000)).toBeNull();
  // Weiterlaufen nach langer Pause darf nicht sofort wieder anhalten.
  const again = resumeRun(paused, NOW + 90 * 60_000);
  expect(idleSince(again, trackOf(again, straight(NOW, 300, 3)), NOW + 91 * 60_000)).toBeNull();
});

test('auf dem Laufband und bei schlechtem Empfang geht keine Zeit verloren', () => {
  const at = NOW + 25 * 60_000;
  const still: Point[] = straight(NOW, 25 * 60, 0);
  expect(idleSince(run, trackOf(run, still), at)).toBe(at);
  const blurred = [...straight(NOW, 600, 3), ...straight(NOW + 601_000, 900, 3, 1803, 45)];
  expect(idleSince(run, trackOf(run, blurred), at)).toBeNull();
  // Ohne Punkte war die App weg: bis zum letzten Punkt.
  expect(idleSince(run, trackOf(run, blurred), at + 3 * 3_600_000, false)).toBe(NOW + 1501_000);
  // Im Keller kommt kein einziger Punkt: Eine Stunde lang läuft die Zeit weiter.
  expect(idleSince(run, trackOf(run, []), at)).toBeNull();
  expect(idleSince(run, trackOf(run, []), NOW + 8 * 3_600_000)).toBe(NOW + 3_600_000);
  expect(idleSince(run, trackOf(run, []), at, false)).toBe(NOW);
});

const done = { id: 'r1', startTime: NOW, endTime: NOW + 1_800_000, seconds: 1690, meters: 5214 };

describe('als Training', () => {
  test('nimmt die eigene Laufübung und enthält keinen Ort', () => {
    const w = runWorkout(library(), done, 'Laufen', NOW);
    expect(w.exercises).toEqual([{ exId: 'e9', exName: 'Laufen', exType: 'cardio', sets: [{ km: 5.21, time: '28:10', pace: '5:24', done: true }] }]);
    expect(isRun(library(), w)).toBe(true);
    expect(thisWeek(library({ workouts: [w] }), new Date(NOW)).workouts).toBe(1);
    expect(runDetails(w, 'de')).toEqual(['5,21\u00a0km', '28:10', '5:24\u00a0/km']);
  });
  test('ohne Laufübung ein freier Eintrag, ohne Strecke nur die Zeit', () => {
    const w = runWorkout(library({ exercises: [] }), { ...done, meters: 40 }, 'Laufen', NOW);
    expect(w.exercises[0]).toMatchObject({ isCustom: true, customName: 'Laufen', exType: 'cardio', sets: [{ km: null, time: '28:10', pace: '' }] });
  });
  test('Krafttraining ist kein Lauf', () => {
    expect(isRun(library(), workout({ exercises: [{ exId: 'e1', sets: [strength(80, 8)] }] }))).toBe(false);
    expect(isRun(library(), workout())).toBe(false);
    const rowing = { isCustom: true, customName: 'Rudern', exType: 'cardio' as const, sets: [{ km: 5, time: '20:00', done: true }] };
    expect(isRun(library(), workout({ exercises: [rowing] }))).toBe(false);
    const parts = { ...rowing, customName: 'Laufen', sets: [...rowing.sets, ...rowing.sets] };
    expect(isRun(library(), workout({ exercises: [parts] }))).toBe(false);
  });
  test('Strecke immer mit zwei Stellen und abgerundet', () => {
    expect(distanceText(5219, 'de')).toBe('5,21 km');
    expect(distanceText(0, 'en')).toBe('0.00 km');
  });
});

test('ein Lauf mit Uhr und Handy steht nur einmal im Verlauf', () => {
  const health = { ...done, id: 'h', startTime: NOW + 20_000, endTime: NOW + 1_790_000, source: 'Apple Watch' };
  const lib = library({ workouts: [runWorkout(library(), done, 'Laufen', NOW)] });
  expect(newHealthRuns(lib, [health])).toEqual([]);
  const other = { ...health, id: 'h2', startTime: NOW + DAY, endTime: NOW + DAY + 1000 };
  expect(newHealthRuns(lib, [other])).toEqual([other]);
  // Dieselbe Runde aus zwei Apps: Die Uhr geht vor.
  expect(newHealthRuns(library(), [{ ...health, id: 'x', source: 'Strava' }, health])).toEqual([health]);
  // Krafttraining zur selben Zeit verdeckt keinen Lauf.
  const gym = library({ workouts: [workout({ endTime: NOW + 3_600_000, exercises: [{ exId: 'e1', sets: [strength(80, 8)] }] })] });
  const [row] = healthRows(gym, [health]);
  expect(healthId(row)).toBe('h');
  expect(healthId(gym.workouts[0])).toBeNull();
});

describe('Schritte', () => {
  const noon = new Date(2026, 11, 28, 12).getTime();
  test('der halbe älteste Tag überschreibt den ganzen nicht', () => {
    expect(mergeSteps({ '2026-12-20': 8000, '2026-12-01': 5 }, { '2026-12-20': 300, '2026-12-21': 4000.4, '2026-12-22': 0 }))
      .toEqual({ '2026-12-01': 5, '2026-12-20': 8000, '2026-12-21': 4000 });
  });
  test('fehlende Tage sind nicht null Schritte, heute zählt nicht zum Schnitt', () => {
    const list = lastDays({ '2026-12-28': 100, '2026-12-27': 6000, '2026-12-25': 9000 }, 7, noon);
    expect(list.map((x) => x.steps)).toEqual([null, null, null, 9000, null, 6000, 100]);
    expect(averageSteps(list, noon)).toBe(7500);
    expect(averageSteps(lastDays({}, 7, noon), noon)).toBeNull();
  });
});
