import type { Route } from '../src/core/run';
import { bestTimes, doneRuns, inHistory, jumpedFar, runWeeks } from '../src/core/run-stats';
import { musicLink } from '../src/core/music';
import { workoutDomain } from '../src/core/exercises';
import type { Workout, WorkoutEntry, WorkoutSet } from '../src/core/types';
import { library, NOW, strength, workout } from './fixtures';

const running = (...sets: Partial<WorkoutSet>[]): WorkoutEntry =>
  ({ isCustom: true, customName: 'Laufen', customCategory: 'Cardio', exType: 'cardio', sets: sets.map((s) => ({ done: true, ...s })) });
const at = (id: string, daysAgo: number, ...exercises: WorkoutEntry[]): Workout => workout({ daysAgo, id, exercises });
const lift: WorkoutEntry = { isCustom: true, customName: 'Bankdrücken', exType: 'strength', sets: [strength(60, 8)] };
const route = (...splits: number[]): Route => ({ lines: [], splits });

it('zählt Läufe auch mitten im Training und mehrere Abschnitte zusammen', () => {
  const lib = library({ workouts: [at('a', 1, lift, running({ km: 1.1, time: '6:00' }, { km: 2.2, time: '12:30' })), at('b', 0, running({ km: 5, time: '25:00' })), at('c', 0, lift), at('leer', 0, running({}))] });
  expect(doneRuns(lib).map((r) => [r.workout.id, r.km, r.secs])).toEqual([['b', 5, 1500], ['a', 3.3, 1110]]);
});

it('Wochen: acht Stück, die laufende am Ende, ältere Läufe fallen heraus', () => {
  const lib = library({ workouts: [at('a', 0, running({ km: 5, time: '25:00' })), at('b', 7, running({ time: '20:00' })), at('c', 80, running({ km: 9 }))] });
  const weeks = runWeeks(doneRuns(lib), NOW);
  expect(weeks).toHaveLength(8);
  expect(weeks.at(-1)).toMatchObject({ runs: 1, km: 5, secs: 1500 });
  expect(weeks.at(-2)).toMatchObject({ runs: 1, km: 0, secs: 1200 });
  expect(weeks.reduce((n, w) => n + w.runs, 0)).toBe(2);
});

it('Bestzeiten nur aus gemessenen Kilometern am Stück', () => {
  const lib = library({ workouts: [at('a', 0, running({ km: 6, time: '30:00' })), at('b', 1, running({ km: 2 })), at('hand', 2, running({ km: 10, time: '20:00' }))] });
  const bests = bestTimes(doneRuns(lib), [
    { workoutId: 'a', route: route(320, 300, 310, 300, 290, 330) },
    { workoutId: 'b', route: route(280, 400) },
    // Gelöschtes Training und gelöschter Satz
    { workoutId: 'weg', route: route(100, 100, 100, 100, 100) },
    { workoutId: 'b', route: { ...route(90), doneAt: 5 } },
  ]);
  expect(bests.map((b) => [b.km, b.secs, b.workout.id])).toEqual([[1, 280, 'b'], [5, 1520, 'a']]);
});

it('Hinweis nach einem großen Sprung, aber nicht ohne Vergleich, bei wenig Mehr oder Tage später', () => {
  const far = (last: number, before: [number, number][], ago = 0) =>
    jumpedFar(doneRuns(library({ workouts: [at('x', ago, running({ km: last })), ...before.map(([km, days], i) => at(`${i}`, days, running({ km })))] })), NOW);
  expect(far(6, [[5, 3], [4, 10]])).toBe(true);
  expect(far(5.4, [[5, 3]])).toBe(false);
  expect(far(1.4, [[1, 3]])).toBe(false);
  expect(far(6, [])).toBe(false);
  expect(far(6, [[4, 40]])).toBe(false);
  expect(far(6, [[4, 10]], 4)).toBe(false);
  expect(jumpedFar([], NOW)).toBe(false);
});

it('Verlauf: nur Gelaufenes steht unter „Laufen“, Gemischtes unter beidem', () => {
  const lib = library();
  const areas = (w: Workout) => (['all', 'gym', 'mobility', 'run'] as const).filter((area) => inHistory(lib, w, workoutDomain(lib, w), area));
  expect(areas(at('a', 0, running({ km: 5 })))).toEqual(['all', 'run']);
  expect(areas(at('b', 0, lift, running({ km: 5 })))).toEqual(['all', 'gym', 'run']);
  expect(areas(at('c', 0, lift))).toEqual(['all', 'gym']);
});

it('Musik: nur echte Links zu Spotify, sauber neu zusammengesetzt', () => {
  const clean = 'https://open.spotify.com/playlist/37i9dQZF1DX76Wlfdnj7AP';
  for (const text of [clean, ` ${clean}?si=abc123 `, `${clean}/`, 'https://open.spotify.com/intl-de/playlist/37i9dQZF1DX76Wlfdnj7AP?si=1', 'spotify:playlist:37i9dQZF1DX76Wlfdnj7AP']) expect(musicLink(text)).toBe(clean);
  expect(musicLink('https://open.spotify.com/collection/tracks')).toBe('https://open.spotify.com/collection/tracks');
  for (const text of [
    '', 'spotify', 'http://open.spotify.com/playlist/abc', 'https://open.spotify.com.evil.com/playlist/abc', 'https://evil.com/https://open.spotify.com/playlist/abc',
    'https://open.spotify.com@evil.com/playlist/abc', 'https://open.spotify.com/authorize/abc', 'https://open.spotify.com/playlist/../x', 'javascript:alert(1)', `${clean}\nhttps://evil.com`, 'spotify:playlist:a:b',
  ]) expect(musicLink(text)).toBeNull();
});
