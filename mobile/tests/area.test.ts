// Ein Trainingsbereich für Kraft und Mobility.
import { entryDomain, inArea, findExercises, templateDomain, workoutDomain } from '../src/core/exercises';
import { mobilityOf, previousBest, summarize, thisWeek, workSets } from '../src/core/workout';
import type { Template, WorkoutEntry } from '../src/core/types';
import { library, NOW, strength, workout } from './fixtures';

const bench: WorkoutEntry = { exId: 'e1', sets: [strength(40, 8, { type: 'W' }), strength(80, 8)] };
const stretch: WorkoutEntry = { exId: 'e10', sets: [{ minutes: 1.5, done: true }, { minutes: 1, done: true }] };
const freeStretch: WorkoutEntry = { isCustom: true, customName: 'Nacken', customCategory: 'Dehnen', exType: 'stretch', sets: [{ minutes: 2 }] };
const template = (exerciseIds: string[], domain?: Template['domain']): Template =>
  ({ id: 't', name: 'T', type: 'training', exerciseIds, domain }) as Template;

describe('Bereich', () => {
  const lib = library();

  it('kommt aus den Übungen, auch aus freien', () => {
    expect(workoutDomain(lib, workout({ exercises: [bench] }))).toBe('gym');
    expect(workoutDomain(lib, workout({ exercises: [freeStretch] }))).toBe('mobility');
    expect(workoutDomain(lib, workout({ exercises: [bench, freeStretch] }))).toBe('mixed');
    expect(workoutDomain(lib, workout())).toBe('gym');
  });
  it('bleibt bei gelöschten Übungen so, wie er gespeichert ist', () => {
    const gone: WorkoutEntry = { exId: 'weg', sets: [{ secs: 30 }] };
    expect(workoutDomain(lib, workout({ domain: 'mobility', exercises: [gone] }))).toBe('mobility');
    expect(workoutDomain(lib, workout({ exercises: [gone] }))).toBe('gym');
    expect(workoutDomain(lib, workout({ domain: 'mixed', exercises: [gone, bench] }))).toBe('mixed');
    expect(workoutDomain(lib, workout({ domain: 'gym', exercises: [gone, freeStretch] }))).toBe('mixed');
    // Beim Wiederholen gibt es noch keinen gespeicherten Bereich: Die bekannten Übungen entscheiden.
    expect(workoutDomain(lib, workout({ exercises: [gone, stretch] }))).toBe('mobility');
    expect(entryDomain(lib, gone, workout({ domain: 'mobility', exercises: [gone] }))).toBe('mobility');
    expect(entryDomain(lib, gone, workout({ exercises: [gone, bench] }))).toBe('gym');
  });
  it('gilt auch für Vorlagen', () => {
    expect(templateDomain(lib, template(['e1', 'e10']))).toBe('mixed');
    expect(templateDomain(lib, template(['e10', 'weg']))).toBe('mobility');
    expect(templateDomain(lib, template(['weg'], 'mobility'))).toBe('mobility');
    expect(templateDomain(lib, template([]))).toBe('gym');
  });
  it('filtert Gemischtes in beide Richtungen', () => {
    expect(inArea('mixed', 'gym') && inArea('mixed', 'mobility') && inArea('gym', 'all')).toBe(true);
    expect(inArea('gym', 'mobility')).toBe(false);
    expect(findExercises(lib, '', 'mobility').map((e) => e.id)).toEqual(['e10']);
    expect(findExercises(lib, '', 'gym').map((e) => e.id)).not.toContain('e10');
    expect(findExercises(lib, 'bank', 'mobility')).toEqual([]);
  });
});

describe('Dehnen', () => {
  const lib = library();
  const mixed = workout({ exercises: [bench, stretch] });

  it('zählt in Minuten statt in Sätzen', () => {
    expect(workSets(lib, mixed)).toBe(1);
    expect(mobilityOf(lib, [mixed])).toEqual({ minutes: 3, sets: 0 });
    expect(summarize(lib, { ...mixed, endTime: NOW })).toMatchObject({ sets: 1, warmups: 1, mobility: { minutes: 3, sets: 0 } });
    expect(mobilityOf(lib, [workout({ exercises: [{ ...stretch, sets: [{ secs: 20 }] }] })]).minutes).toBe(1);
    expect(mobilityOf(lib, [workout({ exercises: [bench] })])).toEqual({ minutes: 0, sets: 0 });
    // Stoppuhr und Intervalle aus der Web-App
    expect(mobilityOf(lib, [workout({ exercises: [{ ...stretch, sets: [], timerSec: 600, hiitSets: [{ totalSec: 120 }] }] })]).minutes).toBe(12);
  });
  it('zeigt Mobility ohne Zeit als eigene Sätze, ohne Rekorde', () => {
    const own = library({ exercises: [{ id: 'k', name: 'Katze-Kuh', category: 'Mobility' }] });
    const reps = (n: number): WorkoutEntry => ({ exId: 'k', sets: [strength(0, n), strength(0, n)] });
    const today = workout({ exercises: [reps(12)] });
    expect(mobilityOf(own, [today])).toEqual({ minutes: 0, sets: 2 });
    expect(workSets(own, today)).toBe(0);
    expect(previousBest({ ...own, workouts: [workout({ daysAgo: 3, exercises: [reps(10)] })] }, today, reps(12))).toBeNull();
  });
  it('zählt allein nicht als Training der Woche', () => {
    // Dienstag, 22.12.2026: Montag gehört dazu, Sonntag nicht.
    const week = library({ workouts: [
      { ...mixed, id: 'a' },
      workout({ daysAgo: 1, exercises: [stretch] }),
      workout({ daysAgo: 2, exercises: [bench, stretch] }),
    ] });
    expect(thisWeek(week, new Date(NOW))).toEqual({ workouts: 1, sets: 1, mobility: { minutes: 5, sets: 0 } });
    expect(thisWeek(lib, new Date(NOW))).toEqual({ workouts: 0, sets: 0, mobility: { minutes: 0, sets: 0 } });
  });
});
