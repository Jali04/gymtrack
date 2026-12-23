// Krank, Urlaub, Deload und der leichtere Einstieg nach einer Pause.
import { currentBreak, dayKey, easePlan, endAbsence, putAbsence, dropAbsence, adoptAbsences, absenceOn } from '../src/core/ease';
import { mergeItem } from '../src/core/edits';
import { emptyLibrary } from '../src/core/exercises';
import type { Absence, AbsenceMode, WeekStatus, Workout } from '../src/core/types';
import { finishWorkout, isOld, lastTime, prepareEntry } from '../src/core/workout';
import { DAY, library, NOW, strength, workout } from './fixtures';

const day = (ago: number) => dayKey(NOW - ago * DAY);
const away = (mode: AbsenceMode, from: number, to: number | null, id = 'a'): Absence => ({ id, mode, from: day(from), to: to == null ? null : day(to) });
const lib = (workouts: Workout[], absences: Absence[] = [], more = {}) =>
  library({ workouts, profile: { ...emptyLibrary().profile, weekStatus: { absences }, ...more } });
const done = (daysAgo: number, sets = [strength(100, 8), strength(100, 8), strength(95, 7)], exId = 'e1', more = {}) =>
  workout({ id: `w${daysAgo}${exId}`, daysAgo, exercises: [{ exId, sets, ...more }] });
const today = workout({ id: 'heute', exercises: [] });
const prepared = (l: ReturnType<typeof lib>, current = today, unit?: 'lbs') => prepareEntry(l, current, { exId: 'e1', sets: [] }, unit);

describe('Schritte je Pause', () => {
  it.each([
    [6, null, 0], [6, 'sick', 1], [7, null, 0], [13, 'away', 1], [13, 'sick', 2], [14, null, 2], [20, 'sick', 2],
    [21, null, 3], [41, 'sick', 3], [42, null, 4], [200, null, 4],
  ] as const)('%i Tage, %s: %i', (days, reason, steps) => expect(easePlan(days, reason)).toHaveLength(steps));
  it('nach einem halben Jahr keine Kilos mehr', () => expect(easePlan(180, null)[0]).toEqual({ sets: 0.5 }));
});

describe('Leichter starten', () => {
  it('kürzt Gewicht und Sätze und gibt sie zum Abhaken vor', () => {
    const l = lib([done(16)]);
    const entry = prepared(l);
    expect(entry.sets).toHaveLength(2);
    expect(entry.goal!.map((s) => [s.weight, s.reps])).toEqual([[75, 8], [75, 8]]);
    expect(entry.eased).toEqual({ weight: 0.75, sets: 0.6 });
    const last = lastTime(l, today, entry);
    expect(last!.sets).toBe(entry.goal);
    expect(isOld(l, today, entry, last)).toBe(false);
  });
  it('steigt je Übung, nicht je Training, und nimmt immer die Werte von vor der Pause', () => {
    const l = lib([done(20), done(20, undefined, 'e2'), done(3, [strength(75, 8)], 'e1', { eased: { weight: 0.75, sets: 0.6 } })]);
    expect(prepared(l).goal![0].weight).toBe(90);
    expect(prepareEntry(l, today, { exId: 'e2', sets: [] }).goal![0].weight).toBe(75);
  });
  it('danach gelten die vollen Werte von davor und lassen sich abhaken', () => {
    const eased = { eased: { weight: 0.75, sets: 0.6 } };
    const l = lib([done(24), done(8, [strength(75, 8)], 'e1', eased), done(3, [strength(90, 8)], 'e1', eased)]);
    const entry = prepared(l);
    expect(entry).not.toHaveProperty('eased');
    expect(entry.sets).toHaveLength(3);
    const last = lastTime(l, today, entry)!;
    expect(last.sets[0].weight).toBe(100);
    expect(isOld(l, today, entry, last)).toBe(false);
  });
  it('gilt höchstens eine Woche je Schritt', () => {
    expect(currentBreak(lib([done(40), done(10)]), today)?.steps).toHaveLength(3);
    expect(currentBreak(lib([done(26), done(10)]), today)?.steps).toHaveLength(2);
    expect(currentBreak(lib([done(36), done(20), done(13), done(6)]), today)).toBeNull();
  });
  it('„Normal trainieren“ nimmt nichts weg', () => {
    const entry = prepared(lib([done(16)]), { ...today, normal: true });
    expect(entry).not.toHaveProperty('goal');
    expect(entry.sets).toHaveLength(3);
  });
  it('Unterstützung wird nicht weniger, Körpergewicht nur in Sätzen kürzer', () => {
    const names = (name: string, sets: any[]) => prepared({ ...lib([done(16, sets)]), exercises: [{ id: 'e1', name, category: '' }] });
    expect(names('Klimmzüge assistiert', [strength(30, 8), strength(30, 8)]).goal).toMatchObject([{ weight: 30 }]);
    expect(names('Liegestütze', [strength(0, 20), strength(0, 20), strength(0, 20)]).goal).toHaveLength(2);
  });
  it('leichte Gewichte in 1-kg-Stufen, lbs in eigenen', () => {
    expect(prepared(lib([done(16, [strength(12, 10)])])).goal![0].weight).toBe(9);
    expect(prepared(lib([done(16, [strength(45.359, 10)])]), today, 'lbs').goal![0].weight).toBeCloseTo(75 * 0.45359237, 2);
  });
  it('Cardio und Dehnen bleiben, wie sie sind', () => {
    const l = lib([done(16, [{ km: 5, time: '25:00' } as any], 'e9')]);
    expect(prepareEntry(l, today, { exId: 'e9', sets: [] })).not.toHaveProperty('eased');
  });
  it('einen Plan von Claude kürzt die App nicht', () => {
    const l = lib([done(16)]);
    l.profile.weekStatus.comeback = { status: 'active', startedAt: NOW - DAY, sessions: 3 };
    expect(prepared(l)).not.toHaveProperty('goal');
  });
  it('beim Beenden bleibt nur der Vermerk', () => {
    const l = lib([done(16)]);
    const entry = prepared(l);
    const end = finishWorkout(l, { ...today, normal: false, exercises: [{ ...entry, sets: [strength(75, 8)] }] });
    expect(end).not.toHaveProperty('normal');
    expect(end.exercises[0]).toMatchObject({ eased: { weight: 0.75, sets: 0.6 } });
    expect(end.exercises[0]).not.toHaveProperty('goal');
  });
});

describe('Deload', () => {
  const l = (absences: Absence[], ...workouts: Workout[]) => lib([done(5), ...workouts], absences);
  it('90 %, halbe Sätze aufgerundet, ohne Dropsatz', () => {
    const entry = prepared(lib([done(5, [strength(100, 8), strength(100, 8), strength(100, 8), strength(60, 8, { type: 'D' })])], [away('deload', 1, null)]));
    expect(entry.goal!.map((s) => s.weight)).toEqual([90, 90]);
  });
  it('rechnet nicht vom Deload weiter herunter und zählt danach nicht als letzter Stand', () => {
    expect(prepared(l([away('deload', 3, null)], done(2, [strength(90, 8)]))).goal![0].weight).toBe(90);
    const after = l([away('deload', 4, 1)], done(2, [strength(90, 8)]));
    expect(lastTime(after, today, { exId: 'e1', sets: [] })!.sets[0].weight).toBe(100);
  });
});

describe('Einträge', () => {
  let n = 0;
  const put = (ws: WeekStatus, entry: object) => putAbsence(ws, entry as Absence, () => `neu${++n}`, NOW);
  const list = (ws: WeekStatus) => ws.absences!.map((a) => [a.mode, a.from, a.to]);
  it('behält fremde Felder und setzt den Modus von heute', () => {
    const ws = put({ weekKey: 7, lastPause: { x: 1 } }, { mode: 'sick', from: day(1), to: null });
    expect(ws).toMatchObject({ weekKey: 7, lastPause: { x: 1 }, mode: 'sick' });
    expect(put(ws, { ...ws.absences![0], to: day(1) })).toMatchObject({ mode: 'normal', absences: [{ id: ws.absences![0].id }] });
  });
  it('was sich überschneidet, weicht aus', () => {
    const ws = put({ absences: [away('vacation', 10, 2)] }, { mode: 'sick', from: day(7), to: day(5) });
    expect(list(ws)).toEqual([['vacation', day(10), day(8)], ['sick', day(7), day(5)], ['vacation', day(4), day(2)]]);
    expect(new Set(ws.absences!.map((a) => a.id)).size).toBe(3);
    expect(list(put({ absences: [away('sick', 5, null)] }, { mode: 'deload', from: day(6), to: day(0) }))).toEqual([['deload', day(6), day(0)], ['sick', dayKey(NOW + DAY), null]]);
  });
  it('wieder fit: endet gestern, heute begonnen verschwindet', () => {
    expect(list(endAbsence({ absences: [away('sick', 3, null)] }, 'a', NOW))).toEqual([['sick', day(3), day(1)]]);
    expect(endAbsence({ absences: [away('sick', 0, null)] }, 'a', NOW)).toMatchObject({ absences: [], mode: 'normal' });
    expect(dropAbsence({ absences: [away('sick', 3, null)] }, 'a', NOW).absences).toEqual([]);
  });
  it('ohne Konto Eingetragenes füllt nur Lücken', () => {
    const ws = { absences: [away('sick', 5, 3)] };
    expect(adoptAbsences(ws, [away('vacation', 4, 1, 'g')], NOW)).toBe(ws);
    expect(adoptAbsences(ws, [away('vacation', 2, 1, 'g')], NOW).absences).toHaveLength(2);
  });
  it('zwei Geräte tragen je etwas ein: beides bleibt', () => {
    const base = { id: 'profile', activeProgramId: null, exerciseFlags: {}, weekStatus: { absences: [away('sick', 30, 28)] }, updated_at: 1 } as any;
    const add = (a: Absence) => ({ ...base, weekStatus: { absences: [...base.weekStatus.absences, a] } });
    const merged = mergeItem(base, add(away('sick', 9, 8, 'x')), add(away('vacation', 5, 1, 'y'))) as any;
    expect(merged.weekStatus.absences.map((a: Absence) => a.id)).toEqual(['a', 'x', 'y']);
  });
  it('Unlesbares stört nicht', () => {
    expect(absenceOn(lib([], [null, { id: 'x' }, { id: 'y', mode: 'foo', from: day(1) }] as any), day(0))).toBeNull();
  });
});
