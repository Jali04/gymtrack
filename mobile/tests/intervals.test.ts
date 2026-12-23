import { clampPlan, cuesAfter, intervalSet, positionAt, PRESETS, PREPARE_SEC, roundsDone, stepSec, workoutSec } from '../src/core/intervals';
import { finishWorkout, stopHold } from '../src/core/workout';
import { library, NOW, workout } from './fixtures';

const plan = { workSec: 20, restSec: 10, rounds: 3 };
const at = (sec: number) => positionAt(plan, PREPARE_SEC + sec);

it('Phasen folgen aus der vergangenen Zeit', () => {
  expect(positionAt(plan, 0)).toMatchObject({ phase: 'prepare', leftSec: 10 });
  expect(at(0)).toMatchObject({ phase: 'work', round: 1, leftSec: 20 });
  expect(at(20)).toMatchObject({ phase: 'rest', round: 1, leftSec: 10 });
  expect(at(30)).toMatchObject({ phase: 'work', round: 2, leftSec: 20 });
  expect(at(79.9)).toMatchObject({ phase: 'work', round: 3 });
  expect(at(80)).toMatchObject({ phase: 'done', round: 3 });
  expect(positionAt({ ...plan, restSec: 0 }, PREPARE_SEC + 20)).toMatchObject({ phase: 'work', round: 2 });
});

it('zählt nur ganz geschaffte Runden', () => {
  const done = (sec: number) => roundsDone(plan, PREPARE_SEC + sec);
  expect([-5, 19, 20, 49, 50, 80].map(done)).toEqual([0, 0, 1, 1, 2, 3]);
  expect(intervalSet('tabata', plan, 2)).toEqual({ mode: 'tabata', workSec: 20, restSec: 10, rounds: 2, totalSec: 50 });
});

it('plant jeden Wechsel genau einmal und bleibt unter der Grenze von iOS', () => {
  expect(cuesAfter(plan, 0).map((c) => [c.at - PREPARE_SEC, c.phase])).toEqual([
    [0, 'work'], [20, 'rest'], [30, 'work'], [50, 'rest'], [60, 'work'], [80, 'done'],
  ]);
  expect(cuesAfter(plan, PREPARE_SEC + 55).map((c) => c.phase)).toEqual(['work', 'done']);
  expect(cuesAfter(PRESETS.emom, 0).filter((c) => c.phase === 'rest')).toEqual([]);
  expect(cuesAfter(clampPlan({ workSec: 1, restSec: 5, rounds: 999 }), 0).length).toBeLessThanOrEqual(60);
  expect(workoutSec(PRESETS.tabata)).toBe(230);
});

it('begrenzt gespeicherte Werte', () => {
  expect(clampPlan({ workSec: 1, restSec: -5, rounds: 0 })).toEqual({ workSec: 5, restSec: 0, rounds: 1 });
  expect(clampPlan({ workSec: NaN, restSec: NaN, rounds: NaN })).toEqual({ workSec: 5, restSec: 0, rounds: 1 });
});

it('gestoppte Zeit landet im Satz, eine vergessene nicht', () => {
  const holdAt = NOW - 45_200;
  expect(stopHold({ secs: null, holdAt }, 'isometric', NOW)).toEqual({ secs: 45 });
  expect(stopHold({ minutes: null, holdAt }, 'stretch', NOW)).toEqual({ minutes: 0.75 });
  expect(stopHold({ secs: 30, holdAt: NOW - 5 * 3_600_000 }, 'time', NOW)).toEqual({ secs: 30 });
  const running = workout({ exercises: [{ exId: 'e10', sets: [{ minutes: 2, holdAt }] }] });
  expect(finishWorkout(library(), running).exercises[0].sets[0]).toEqual({ minutes: 2 });
});

it('Schritte passen zur Länge und gehen auch wieder zurück', () => {
  expect([40, 60, 180, 62].map((s) => stepSec(s, 1))).toEqual([45, 75, 210, 75]);
  expect([45, 60, 75, 180, 210, 62].map((s) => stepSec(s, -1))).toEqual([40, 55, 60, 165, 180, 60]);
});
