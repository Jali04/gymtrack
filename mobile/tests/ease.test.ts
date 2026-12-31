// Krank, Urlaub, Deload und der leichtere Einstieg nach einer Pause.
import { comebackPlan, currentBreak, dayKey, easePlan, endAbsence, endComeback, plannedByClaude, putAbsence, dropAbsence, adoptAbsences, absenceOn } from '../src/core/ease';
import { moreWeightHint } from '../src/core/effort';
import { mergeItem } from '../src/core/edits';
import { emptyLibrary } from '../src/core/exercises';
import type { Absence, AbsenceMode, WeekStatus, Workout } from '../src/core/types';
import { editedWorkout } from '../src/core/past';
import { celebrates, easedAtEnd, easeInHint, finishWorkout, isForgotten, isOld, lastTime, ghostSet, prepareEntry, weightOpen, workoutFromUnit } from '../src/core/workout';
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
    expect(entry.eased).toEqual({ why: 'break', weight: 0.75, sets: 2 / 3 });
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
    expect(end.exercises[0]).toMatchObject({ eased: { why: 'break', weight: 0.75 } });
    expect(end.exercises[0]).not.toHaveProperty('goal');
  });
});

describe('Besondere Fälle', () => {
  const eased = (weight: number) => ({ eased: { why: 'break' as const, weight, sets: 0.6 } });
  const at = (kg: number) => [strength(kg, 8), strength(kg, 8)];
  const top = (l: ReturnType<typeof lib>) => prepared(l).goal?.[0].weight;
  it('eine zweite Pause mitten im Wiedereinstieg macht ihn nicht schneller', () => {
    const before = [done(60), done(8, at(55), 'e1', eased(0.55))];
    expect(top(lib(before, [away('vacation', 8, 1)]))).toBe(70);
    expect(top(lib([done(44), done(6, at(60), 'e1', eased(0.6))], [away('sick', 44, 7, 'a'), away('sick', 5, 2, 'b')]))).toBe(75);
    expect(top(lib([done(76), done(16, at(55), 'e1', eased(0.55))]))).toBe(70);
  });
  it('nach einem halben Jahr gelten die leichten Trainings danach, nie die alten Kilos', () => {
    const back = [12, 9, 6, 3].map((d, i) => done(d, at(40 + 5 * i), 'e1', { eased: { why: 'break', sets: 0.5 } }));
    const l = lib([done(222), ...back]);
    expect(lastTime(l, today, { exId: 'e1', sets: [] })!.sets[0].weight).toBe(55);
    const again = prepared(lib([done(222), done(16, at(40), 'e1', { eased: { why: 'break', sets: 0.5 } })]));
    expect(again.goal?.[0].weight ?? 0).toBeLessThan(40);
    const rare = lib([done(240), done(20, undefined, 'e2'), done(16, undefined, 'e2')]);
    const entry = prepared(rare);
    expect(entry).not.toHaveProperty('goal');
    expect(isOld(rare, today, entry, lastTime(rare, today, entry))).toBe(true);
  });
  it('lange nicht gemachte Übungen richten sich nach ihrer eigenen Pause', () => {
    expect(top(lib([done(60), done(20, undefined, 'e2'), done(16, undefined, 'e2')]))).toBe(55);
  });
  it('Zusatzgewicht wird gekürzt, ohne Gewicht die Wiederholungen', () => {
    const named = (name: string, sets: any[]) => prepared({ ...lib([done(16, sets)]), exercises: [{ id: 'e1', name, category: '' }] });
    expect(named('Dips', [strength(40, 8)]).goal).toMatchObject([{ weight: 30, reps: 8 }]);
    expect(named('Dips', [strength(0, 20)])).toMatchObject({ goal: [{ reps: 15 }], eased: { reps: 0.75, sets: 1 } });
    expect(named('Klimmzüge assistiert', [strength(30, 8)]).goal).toMatchObject([{ weight: 30, reps: 6 }]);
  });
  it('einmal normal trainiert: Der Einstieg ist für diese Übung vorbei', () => {
    const l = lib([done(18)]);
    const first = finishWorkout(l, { ...today, startTime: NOW - 2 * DAY, date: NOW - 2 * DAY, id: 'n', normal: true, exercises: [{ exId: 'e1', sets: at(100) }] });
    expect(first.exercises[0].eased).toBe(false);
    expect(prepared(lib([done(18), first]))).not.toHaveProperty('goal');
    expect(top(lib([done(18), done(2, at(75))]))).toBe(90); // im Web leichter trainiert
  });
  it('schwerer als vorgegeben zählt als neuer Stand', () => {
    const l = lib([done(16)]);
    const end = finishWorkout(l, { ...today, exercises: [{ ...prepared(l), sets: at(110) }] });
    expect(end.exercises[0].eased).toBe(false);
  });
  it('im Deload bewusst normal: Das ist danach der Stand', () => {
    const absences = [away('deload', 3, null)];
    const heavy = finishWorkout(lib([done(5)], absences), { ...today, startTime: NOW - 2 * DAY, date: NOW - 2 * DAY, id: 'n', normal: true, exercises: [{ exId: 'e1', sets: at(110) }] });
    expect(lastTime(lib([done(5), heavy], absences), today, { exId: 'e1', sets: [] })!.sets[0].weight).toBe(110);
  });
  it('im Deload neu begonnen: Die Vorgabe sinkt nicht weiter', () => {
    const l = lib([done(2, at(40), 'e1', { eased: { why: 'deload', sets: 0.5 } })], [away('deload', 3, null)]);
    expect(top(l)).toBe(40);
  });
  it('Deload und Pause zugleich: Es gilt das Leichtere', () => {
    const entry = prepared(lib([done(8)], [away('sick', 7, 3, 's'), away('deload', 2, null, 'd')]));
    expect(entry).toMatchObject({ goal: [{ weight: 85 }, { weight: 85 }], eased: { why: 'break' } });
    expect(entry.sets).toHaveLength(2);
  });
  it('wer immer alle zwei Wochen trainiert, bekommt keine Vorgabe', () => {
    expect(prepared(lib([70, 56, 42, 28, 14].map((d) => done(d))))).not.toHaveProperty('goal');
    expect(top(lib([28, 25, 22, 19, 16].map((d) => done(d))))).toBe(75);
  });
  it('kurz krank zwischen zwei Wochenterminen ist nur ein Schritt', () => {
    expect(currentBreak(lib([done(14), done(7)], [away('sick', 5, 3)]), today)!.steps).toEqual([{ weight: 0.85, sets: 0.7 }]);
    expect(currentBreak(lib([done(14), done(7)], [away('vacation', 5, 3)]), today)).toBeNull();
  });
  it('kein „mehr Gewicht“, bevor das alte wieder geschafft ist', () => {
    const easy = [strength(100, 8, { rpe: 6 }), strength(100, 8, { rpe: 6 })];
    const steps = [12, 9, 6, 3].map((d, i) => done(d, at([55, 70, 80, 90][i]), 'e1', eased([0.55, 0.7, 0.8, 0.9][i])));
    expect(moreWeightHint(lib([done(62, easy), ...steps]), today, { exId: 'e1', sets: [] }, 'kg')).toBeNull();
    expect(moreWeightHint(lib([done(3, easy)]), today, { exId: 'e1', sets: [] }, 'kg')).not.toBeNull();
  });
});

describe('Befunde aus der Prüfung', () => {
  const at = (kg: number, n = 4) => Array.from({ length: n }, () => strength(kg, 8));
  const deload = [away('deload', 3, null)];
  it('kleine Hanteln: Die gerundete Vorgabe gilt nicht als volles Training', () => {
    const l = lib([done(5, at(5))], deload);
    const entry = prepared(l);
    expect(finishWorkout(l, { ...today, exercises: [{ ...entry, sets: at(5, 2) }] }).exercises[0].eased).toBeTruthy();
  });
  it('im Deload neu begonnen: Auch die Sätze werden nicht immer weniger', () => {
    expect(prepared(lib([done(2, at(40))], deload)).sets).toHaveLength(4);
  });
  it('Laufen im Deload ist danach das letzte Mal, nach einer Pause gibt es dafür einen Hinweis', () => {
    const run = (ago: number, km: number) => done(ago, [{ km, time: '30:00', done: true } as any], 'e9');
    const entry = { exId: 'e9', sets: [] };
    expect(lastTime(lib([run(9, 5), run(2, 8)], deload), today, entry)!.sets[0].km).toBe(8);
    expect(easeInHint(lib([run(20, 5)], [away('sick', 18, 2)]), { ...today, exercises: [entry] })).toBe('break');
    expect(easeInHint(lib([run(3, 5)]), { ...today, exercises: [entry] })).toBeNull();
  });
  it('Rekorde werden nur gefeiert, wenn heute normal trainiert wird', () => {
    const celebrated = (l: typeof usual, now: Workout, kind: 'weight' | 'e1rm') => celebrates(l, now, now.exercises[0], { name: 'Bankdrücken', kind, value: 100 });
    const usual = lib([done(3)]);
    const training = (l: typeof usual, more = {}) => ({ ...today, exercises: [prepared(l)], ...more });
    expect(celebrated(usual, training(usual), 'weight')).toBe(true);
    expect(celebrated(usual, training(usual), 'e1rm')).toBe(false);
    for (const l of [lib([done(3)], [away('sick', 1, null)]), lib([done(3)], deload), lib([done(25)])]) {
      expect(celebrated(l, training(l), 'weight')).toBe(false);
    }
    // Deload erst während des Trainings eingetragen, oder bewusst normal trainiert
    const late = lib([done(3)], deload);
    expect(celebrated(late, training(usual), 'weight')).toBe(false);
    expect(celebrated(late, training(usual, { normal: true }), 'weight')).toBe(true);
  });
  it('nach einer Pause wird je Übung gefeiert: nur, was wieder normal läuft', () => {
    const record = { name: 'Rudern', kind: 'weight' as const, value: 100 };
    // 16 Tage Pause sind zwei Schritte: e1 hat beide hinter sich, e2 noch keinen.
    const past = [done(25), done(25, undefined, 'e2'), done(9), done(5)];
    const training = (l: ReturnType<typeof lib>, more = {}): Workout => ({ ...today, exercises: ['e1', 'e2'].map((exId) => prepareEntry(l, today, { exId, sets: [] })), ...more });
    const celebrated = (l: ReturnType<typeof lib>) => training(l).exercises.map((e) => celebrates(l, training(l), e, record));
    const l = lib(past);
    expect(easeInHint(l, training(l))).toBe('break');
    expect(celebrated(l)).toEqual([true, false]);
    // Krank oder im Deload bleibt weiter das ganze Training ruhig.
    expect(celebrated(lib(past, [away('sick', 0, null)]))).toEqual([false, false]);
    expect(celebrated(lib(past, [away('deload', 0, null)]))).toEqual([false, false]);
  });
  it('nie leichter als die leere Stange, dafür weniger Wiederholungen', () => {
    const l = { ...lib([done(25, [strength(25, 10)])]), exercises: [{ id: 'e1', name: 'Bankdrücken', category: 'Brust' }] };
    expect(prepared(l).goal).toMatchObject([{ weight: 20, reps: 7 }]);
  });
  it('wer alle zwei Wochen trainiert, kann die Werte vom letzten Mal abhaken', () => {
    const l = lib([70, 56, 42, 28, 14].map((d) => done(d)));
    const entry = prepared(l);
    expect(isOld(l, today, entry, lastTime(l, today, entry))).toBe(false);
  });
  it('nachträglich korrigiert: Doch volles Gewicht zählt als neuer Stand', () => {
    const before = done(2, at(75, 2), 'e1', { eased: { why: 'break', weight: 0.75, sets: 0.5 } });
    const l = lib([done(18, at(100)), before]);
    const fixed = editedWorkout(l, before, { ...before, exercises: [{ ...before.exercises[0], sets: at(100, 2) }] });
    expect(fixed.exercises[0].eased).toBe(false);
    const less = editedWorkout(l, before, { ...before, exercises: [{ ...before.exercises[0], sets: at(80, 2) }] });
    expect(less.exercises[0].eased).toBeTruthy();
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
  const id = () => `neu${++n}`;
  const put = (ws: WeekStatus, entry: object) => putAbsence(ws, entry as Absence, id, NOW);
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
    expect(list(endAbsence({ absences: [away('sick', 3, null)] }, NOW))).toEqual([['sick', day(3), day(1)]]);
    expect(endAbsence({ absences: [away('sick', 0, null)] }, NOW)).toMatchObject({ absences: [], mode: 'normal' });
    expect(dropAbsence({ absences: [away('sick', 3, null)] }, 'a', NOW).absences).toEqual([]);
  });
  it('ohne Konto Eingetragenes füllt nur Lücken', () => {
    const ws = { absences: [away('sick', 5, 3)] };
    expect(adoptAbsences(ws, [away('vacation', 4, 3, 'g')], id, NOW)).toBe(ws);
    expect(list(adoptAbsences(ws, [away('vacation', 8, 1, 'g')], id, NOW))).toEqual([['vacation', day(8), day(6)], ['sick', day(5), day(3)], ['vacation', day(2), day(1)]]);
    expect(adoptAbsences(ws, [away('vacation', 2, 1, 'g')], id, NOW).absences).toHaveLength(2);
  });
  it('zwei Geräte tragen je etwas ein: beides bleibt', () => {
    const base = { id: 'profile', activeProgramId: null, exerciseFlags: {}, weekStatus: { absences: [away('sick', 30, 28)] }, updated_at: 1 } as any;
    const add = (a: Absence) => ({ ...base, weekStatus: { absences: [...base.weekStatus.absences, a] } });
    const merged = mergeItem(base, add(away('sick', 9, 8, 'x')), add(away('vacation', 5, 1, 'y'))) as any;
    expect(merged.weekStatus.absences.map((a: Absence) => a.id)).toEqual(['a', 'x', 'y']);
  });
  it('„Läuft noch“ lässt später Geplantes stehen', () => {
    const planned = away('vacation', -10, -20, 'v');
    const ws = put({ absences: [planned] }, { mode: 'sick', from: day(0), to: null });
    expect(list(ws)).toEqual([['sick', day(0), null], ['vacation', day(-10), day(-20)]]);
    expect(endAbsence(ws, NOW + DAY).absences).toMatchObject([{ mode: 'sick', to: day(0) }, planned]);
  });
  it('ein laufender Eintrag ersetzt einen, der heute noch gilt', () => {
    const ws = put({ absences: [away('vacation', 3, null, 'v'), away('vacation', 30, 25, 'alt')] }, { mode: 'sick', from: day(4), to: null });
    expect(list(ws)).toEqual([['vacation', day(30), day(25)], ['sick', day(4), null]]);
    expect(ws.mode).toBe('sick');
  });
  it('ein geplanter Urlaub teilt eine laufende Krankheit nicht', () => {
    const ws = put({ absences: [away('sick', 3, null)] }, { mode: 'vacation', from: day(-5), to: day(-10) });
    expect(list(endAbsence(ws, NOW))).toEqual([['sick', day(3), day(1)], ['vacation', day(-5), day(-10)]]);
  });
  it('Beenden ändert nur, was heute gilt, auch doppelt Eingetragenes', () => {
    const without = [{ mode: 'sick', from: day(30), to: day(25) }, { mode: 'sick', from: day(2), to: null }, away('sick', 1, null)];
    expect(list(endAbsence({ absences: without as any }, NOW))).toEqual([['sick', day(30), day(25)], ['sick', day(2), day(1)], ['sick', day(1), day(1)]]);
  });
  it('ein vergessener offener Deload lebt nach einer Krankheit nicht wieder auf', () => {
    expect(list(put({ absences: [away('deload', 50, null)] }, { mode: 'sick', from: day(4), to: day(2) }))).toEqual([['deload', day(50), null], ['sick', day(4), day(2)]]);
  });
  it('ändern zwei Geräte denselben Eintrag, gilt einer ganz', () => {
    const profile = (a: Absence) => ({ id: 'profile', activeProgramId: null, exerciseFlags: {}, weekStatus: { absences: [a] }, updated_at: 1 }) as any;
    const merged = mergeItem(profile(away('vacation', 20, 10)), profile(away('vacation', 20, 18)), profile(away('vacation', 15, 10))) as any;
    expect(merged.weekStatus.absences).toEqual([away('vacation', 20, 18)]);
  });
  it('Unlesbares stört nicht', () => {
    expect(absenceOn(lib([], [null, { id: 'x' }, { id: 'y', mode: 'foo', from: day(1) }] as any), day(0))).toBeNull();
  });
});

describe('Wiedereinstieg mit Claude', () => {
  const plan = {
    status: 'active', startedAt: NOW - DAY, sessions: 2, expiresAt: NOW + 5 * DAY,
    units: [{ name: 'Leicht A', exercises: ['e1', 'weg'] }, { name: 'Leicht B', exercises: ['e2'] }],
    plan: { e1: { sessions: [{ sets: 2, reps: 10, weight: 60, note: 'Locker' }, null] }, e2: { sessions: [null, { sets: 1, reps: 5, weight: 50 }] } },
  };
  const back = (workouts: Workout[], more = {}) => {
    const l = lib(workouts);
    l.profile.weekStatus.comeback = { ...plan, ...more };
    return l;
  };
  const start = (l: ReturnType<typeof lib>, now = NOW) => {
    const p = comebackPlan(l, now)!;
    const current = workoutFromUnit(p.units[p.at], now);
    return current.exercises.map((e) => prepareEntry(l, current, e));
  };

  it('vorzeitig beenden: nur dieser Plan, und er bleibt gespeichert', () => {
    const l = back([done(16)]);
    const { startedAt } = comebackPlan(l, NOW)!;
    const ws = l.profile.weekStatus;
    const ended = endComeback(ws, startedAt, NOW);
    expect(ended).toEqual({ ...ws, comeback: { ...plan, status: 'done', endedAt: NOW, duringPause: false } });
    l.profile.weekStatus = ended;
    expect(comebackPlan(l, NOW)).toBeNull();
    // Trainings von vor dem Beenden behalten die Werte von Claude, spätere nicht, auch wenn die Uhr der Seite nachgeht.
    expect(comebackPlan(l, NOW - 1)).toBeNull();
    expect([plannedByClaude(l, 'e1', NOW - 1)?.sets, plannedByClaude(l, 'e1', NOW)]).toEqual([expect.any(Number), null]);
    expect(endComeback(ws, startedAt - 1, NOW)).toBe(ws);
    expect(endComeback(ended, startedAt, NOW + 1)).toBe(ended);
    const during = (mode: string) => endComeback({ ...ws, absences: [{ id: 'a', mode, from: dayKey(NOW), to: null }] } as any, startedAt, NOW).comeback!.duringPause;
    expect([during('sick'), during('deload')]).toEqual([true, false]);
  });

  it('ein neuer Plan von Claude überlebt, dass hier der alte beendet wurde', () => {
    const fields = (comeback: object) => ({ id: 'profile', activeProgramId: null, exerciseFlags: {}, weekStatus: { mode: 'normal', comeback } }) as any;
    const mine = endComeback({ comeback: plan }, plan.startedAt, NOW).comeback!;
    const fresh = { ...plan, startedAt: NOW - 1000, sessions: 1 };
    const merged = (remote: object) => (mergeItem(fields(plan), fields(mine), fields(remote)) as any).weekStatus.comeback;
    expect(merged(fresh)).toEqual(fresh);
    expect(merged({ ...plan, note: 'x' })).toEqual({ ...mine, note: 'x' });
  });

  it('zeigt die Einheit, die dran ist, und trägt deren Werte zum Abhaken ein', () => {
    const l = back([done(16)]);
    expect(comebackPlan(l, NOW)).toMatchObject({ at: 0, units: [{ name: 'Leicht A', exerciseIds: ['e1'] }, {}] });
    const [entry] = start(l);
    expect(entry.goal).toEqual([{ type: 'N', weight: 60, reps: 10 }, { type: 'N', weight: 60, reps: 10 }]);
    expect(entry.sets).toHaveLength(2);
    expect(entry.eased).toEqual({ why: 'break', sets: 2 / 3, weight: 0.6 });
    expect(isOld(l, today, entry, lastTime(l, today, entry))).toBe(false);
  });
  it('nach der ersten Einheit kommt die zweite, danach nichts mehr', () => {
    expect(comebackPlan(back([done(16), done(0.5)]), NOW)?.at).toBe(1);
    expect(comebackPlan(back([done(16), done(0.5), done(0.2)]), NOW)).toBeNull();
    expect(comebackPlan(back([done(16)], { expiresAt: NOW - 1 }), NOW)).toBeNull();
    expect(comebackPlan(back([done(16)], { status: 'dismissed' }), NOW)).toBeNull();
  });
  it('ist der Plan nicht leichter als vorher, zählt das Training normal', () => {
    expect(start(back([done(16, [strength(50, 8)])]))[0]).not.toHaveProperty('eased');
    expect(start(back([]))[0]).not.toHaveProperty('eased');
  });
  it('zählt ein Training auch, wenn es nach dem Öffnen der App begonnen hat', () => {
    const l = back([done(16), done(-0.1)]);
    expect(comebackPlan(l, NOW)).toMatchObject({ at: 1 });
    expect(comebackPlan(l, NOW + 0.2 * DAY)?.at).toBe(1);
  });
  it('eine reine Mobility-Einheit zählt mit Mobility als erledigt, sonst nicht', () => {
    const stretch = workout({ id: 'm', daysAgo: 0.5, exercises: [{ exId: 'mob', sets: [{ type: 'N', minutes: 5, done: true }] }] });
    const l = (units: unknown) => {
      const x = back([stretch], { units });
      x.exercises = [...x.exercises, { id: 'mob', name: 'Dehnen', category: 'Dehnen' } as never];
      return x;
    };
    expect(comebackPlan(l([{ exercises: ['mob'] }, { exercises: ['e1'] }]), NOW)?.at).toBe(1);
    expect(comebackPlan(l([{ exercises: ['e1'] }, { exercises: ['e2'] }]), NOW)?.at).toBe(0);
  });
  it('sagt, wenn man seit dem Plan wieder krank war oder heute schon trainiert hat', () => {
    const l = back([done(16)], { startedAt: NOW - 5 * DAY });
    l.profile.weekStatus.absences = [away('sick', 3, 2)];
    expect(comebackPlan(l, NOW)).toMatchObject({ sickSince: true, doneToday: false });
    expect(comebackPlan(back([done(0)]), NOW)).toMatchObject({ sickSince: false, doneToday: true });
  });
  it('ohne frühere Werte stehen die geplanten trotzdem zum Abhaken da', () => {
    const [entry] = start(back([]));
    expect(ghostSet(entry, 1, null)).toMatchObject({ weight: 60, reps: 10 });
  });

  const one = (x: object, sets: object[]) => {
    const l = back([done(16, sets as never)], { plan: { e1: { sessions: [{ sets: sets.length, ...x }] } } });
    return { l, entry: start(l)[0] };
  };
  const ended = ({ l, entry }: ReturnType<typeof one>, sets: object[]) =>
    finishWorkout(l, { ...today, exercises: [{ ...entry, sets: sets.map((s) => ({ ...s, done: true })) as never }] }, { now: NOW + 60_000 }).exercises[0].eased;
  it.each([
    ['weniger Wiederholungen', { weight: 100, reps: 5 }, [strength(100, 8)], true],
    ['ohne Zusatzgewicht', { weight: 0, reps: 8 }, [strength(20, 8)], true],
    ['Gewicht offen', { reps: 8 }, [strength(100, 8)], true],
    ['gerundet, aber weniger Wiederholungen', { weight: 61.25, reps: 5 }, [strength(61.235, 8)], true],
    ['leichtere Sätze danach zählen nicht', { weight: 100, reps: 8 }, [strength(100, 8), strength(80, 12)], false],
    ['gleich', { weight: 100, reps: 8 }, [strength(100, 8)], false],
    ['schwerer mit weniger Wiederholungen', { weight: 110, reps: 5 }, [strength(100, 8)], false],
  ])('leichter als vorher? %s', (_, plan, sets, expected) => expect(!!one(plan, sets).entry.eased).toBe(expected));
  it('Halten: kürzer ist leichter', () => {
    const l = back([done(16, [{ type: 'N', secs: 60 }] as never)], { plan: { e1: { sessions: [{ sets: 1, secs: 20 }] } } });
    l.profile.exerciseFlags = { e1: { type: 'isometric' } };
    expect(start(l)[0]).toMatchObject({ goal: [{ secs: 20 }], eased: { why: 'break' } });
  });
  it.each([[40, true], [20, false], [10, false]])('mit Unterstützung: %i statt 20 kg Hilfe', (weight, expected) => {
    const l = back([done(16, [strength(20, 8)])], { plan: { e1: { sessions: [{ sets: 1, reps: 8, weight }] } } });
    l.exercises = l.exercises.map((e) => (e.id === 'e1' ? { ...e, name: 'Klimmzüge assistiert' } : e));
    expect(!!start(l)[0].eased).toBe(expected);
  });
  it('mit Unterstützung zählt der Satz mit der wenigsten Hilfe', () => {
    const l = back([done(16, [strength(20, 8), strength(10, 10)])], { plan: { e1: { sessions: [{ sets: 2, reps: 8, weight: 20 }] } } });
    l.exercises = l.exercises.map((e) => (e.id === 'e1' ? { ...e, name: 'Klimmzüge assistiert' } : e));
    expect(!!start(l)[0].eased).toBe(true);
  });
  it('ein Satz ohne Gewicht zählt bei Unterstützung nicht als ohne Hilfe', () => {
    const l = back([done(16, [strength(20, 8)])], { plan: { e1: { sessions: [{ sets: 2, reps: 8, weight: 30 }] } } });
    l.exercises = l.exercises.map((e) => (e.id === 'e1' ? { ...e, name: 'Klimmzüge assistiert' } : e));
    const [entry] = start(l);
    expect(easedAtEnd(l, today, { ...entry, sets: [strength(30, 8), { type: 'N', reps: 8 }] }).eased).toMatchObject({ why: 'break' });
  });
  it('ein Training, das vor dem Plan begann, bekommt die normale Schonung', () => {
    const l = back([done(16)], { startedAt: NOW + 1000 });
    expect(prepared(l).eased).toMatchObject({ why: 'break', weight: 0.75 });
  });
  it('wer trotz Plan so viel macht wie vorher, bekommt keinen Vermerk', () => {
    const x = one({ weight: 60, reps: 8 }, [strength(100, 8)]);
    expect(ended(x, [strength(100, 8)])).toBe(false);
    expect(ended(x, [strength(60, 8)])).toMatchObject({ why: 'break' });
  });
  it('auch beim späteren Bearbeiten zählt die Einheit von damals', () => {
    const l = back([done(16, [strength(100, 8)]), done(0.5), done(0.2)]);
    const was = { ...workout({ id: 'w0.5e1', daysAgo: 0.5, exercises: [] }) };
    const entry = { exId: 'e1', sets: [{ ...strength(100, 8), done: true }], eased: { why: 'break' as const, sets: 0.5 } };
    expect(easedAtEnd(l, was, entry)).toEqual({ eased: false });
  });
  it('ohne genanntes Gewicht muss man eines eintragen', () => {
    const { l, entry } = one({ reps: 8 }, [strength(100, 8)]);
    expect(weightOpen(l, today, entry)).toBe(true);
    const free = one({ reps: 8 }, [{ type: 'N', reps: 12 }]);
    expect(weightOpen(free.l, today, free.entry)).toBe(false);
  });
  it('„Normal trainieren“ lässt den Plan weg', () => {
    const l = back([done(16)]);
    const entry = prepared(l, { ...today, normal: true });
    expect(entry).not.toHaveProperty('goal');
    expect(isOld(l, { ...today, normal: true }, entry, lastTime(l, today, entry))).toBe(false);
  });
  it.each([
    ['units fehlt', { units: undefined }], ['units ist Text', { units: 'x' }], ['Einheit leer', { units: [null] }], ['Übungen weg', { units: [{ exercises: ['weg'] }] }],
  ])('%s: keine Karte', (_, more) => expect(comebackPlan(back([done(16)], more), NOW)).toBeNull());
  it.each([[null], ['x'], [{ e1: null }], [{ e1: { sessions: 'x' } }], [{ e1: { sessions: [7] } }]])('unlesbarer Plan %j: Training startet trotzdem', (broken) => {
    const [entry] = start(back([done(16)], { plan: broken }));
    expect(entry).not.toHaveProperty('goal');
  });
  it('unsinnige Zahlen fallen weg', () => {
    const [entry] = start(back([done(16)], { plan: { e1: { sessions: [{ sets: 999, reps: -4, weight: 'viel' }] } } }));
    expect(entry.goal).toHaveLength(10);
    expect(entry.goal![0]).toEqual({ type: 'N' });
  });
});

it('vergessen zu beenden: ab sechs Stunden', () => {
  expect(isForgotten(workout({ exercises: [] }), NOW + 5 * 3_600_000)).toBe(false);
  const old = { ...workout({ exercises: [] }), startTime: NOW };
  expect(isForgotten(old, NOW + 6 * 3_600_000)).toBe(true);
  // Wer eben noch einen Satz abgehakt hat, trainiert.
  expect(isForgotten({ ...old, exercises: [{ exId: 'e1', sets: [{ ...strength(100, 8), done: true, doneAt: NOW + 5 * 3_600_000 }] }] }, NOW + 7 * 3_600_000)).toBe(false);
});
