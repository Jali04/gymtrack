import { readBackup, toBackup, toCsv } from '../src/core/backup';
import { emptyLibrary, workoutDomain } from '../src/core/exercises';
import {
  adoptSports, fieldsOf, isUnit, mergeFields, newUnit, pauseUnit, resumeUnit, sortedSports, unitMs, unitOf, unitsOf, unitTexts, unitWorkout, valueFrom, withSportIds, withUnit,
} from '../src/core/sports';
import { fromSport, toSport, toWorkout } from '../src/core/rows';
import { downloadLibrary } from '../src/core/sync';
import type { Library, Sport } from '../src/core/types';
import { finishWorkout, summarize, thisWeek } from '../src/core/workout';
import { fakeDb } from './fake-db';

const boxing: Sport = {
  id: 'sport_box', name: 'Boxen', icon: 'boxing', domain: 'gym', draft: false, archived: false,
  fields: [{ id: 'rounds', kind: 'rounds' }, { id: 'focus', kind: 'focus', options: ['Technik', 'Sparring'] }, { id: 'counter', kind: 'counter', name: 'Treffer' }],
};
const at = new Date(2026, 11, 30, 18).getTime();
const span = { id: 'u1', startTime: at, endTime: at + 3_600_000 };
const data = { secs: 3600, effort: 7, values: { rounds: 8, focus: 'Technik, Sparring', counter: 14 } };
const unit = () => unitWorkout(boxing, data, span, at);
const lib = (patch: Partial<Library> = {}): Library => ({ ...emptyLibrary(), sports: [boxing], ...patch });

describe('Einheit', () => {
  test('ist ein normales Training mit einem Zeitsatz', () => {
    const w = unit();
    expect(w).toMatchObject({ templateName: 'Boxen', templateId: null, domain: 'gym', exercises: [{ isCustom: true, customName: 'Boxen', exType: 'time', sportId: 'sport_box' }] });
    expect(w.exercises[0].sets).toEqual([{ secs: 3600, done: true, x_effort: 7, x_rounds: 8, x_focus: 'Technik, Sparring', x_counter: 14 }]);
    expect(isUnit(w)).toBe(true);
    // Zeile hin und zurück, wie aus der Datenbank
    expect(toWorkout(JSON.parse(JSON.stringify({ ...w, start_time: w.startTime, end_time: w.endTime, template_name: w.templateName }))).exercises).toEqual(w.exercises);
  });

  test('liest ihre Werte mit den Bausteinen von damals', () => {
    expect(unitOf(unit().exercises[0])).toMatchObject(data);
    expect(unitTexts(unit().exercises[0], 'de')).toEqual(['8\u00a0Runden', 'Technik, Sparring', '14\u00a0Treffer', 'Anstrengung 7/10']);
    expect(unitOf({ isCustom: true, sportId: 'x', sportFields: '{kaputt', sets: [{ secs: 60 }] })).toEqual({ fields: [], secs: 60, effort: null, values: {} });
  });

  test('zählt fürs Wochenziel, als Mobility nicht', () => {
    const now = new Date(at + 7_200_000);
    expect(thisWeek(lib({ workouts: [unit()] }), now)).toEqual({ workouts: 1, sets: 1, mobility: { minutes: 0, sets: 0 } });
    const yoga = unitWorkout({ ...boxing, domain: 'mobility' }, data, span);
    expect(workoutDomain(lib(), yoga)).toBe('mobility');
    expect(thisWeek(lib({ workouts: [yoga] }), now)).toEqual({ workouts: 0, sets: 0, mobility: { minutes: 60, sets: 0 } });
    expect(summarize(lib(), unit())).toMatchObject({ minutes: 60, volumeKg: null, records: [] });
  });

  test('Korrigieren ersetzt nur Bekanntes', () => {
    const w = unit();
    w.exercises[0].sets[0].x_neu = 'bleibt';
    const next = withUnit(w, { secs: 1800, effort: null, values: { rounds: 6 } });
    expect(next.exercises[0].sets).toEqual([{ secs: 1800, done: true, x_rounds: 6, x_neu: 'bleibt' }]);
    expect(next.endTime).toBe(at + 1_800_000);
    // Pausen stecken im Ende. Ohne neue Dauer bleibt es stehen.
    expect(withUnit({ ...w, endTime: at + 5_000_000 }, data).endTime).toBe(at + 5_000_000);
  });

  test('Korrigieren lässt stehen, was ein anderes Gerät inzwischen geändert hat', () => {
    const latest = withUnit(unit(), { ...data, secs: 1800, values: { ...data.values, rounds: 9 } });
    const next = withUnit(latest, { ...data, effort: 5, values: { rounds: 8, counter: 14 } }, data);
    expect(unitOf(next.exercises[0])).toMatchObject({ secs: 1800, effort: 5, values: { rounds: 9, counter: 14 } });
    expect(unitOf(next.exercises[0]).values).not.toHaveProperty('focus');
  });

  test('Längere Dauer endet nie in der Zukunft', () => {
    const long = { ...data, secs: 7200 };
    expect(withUnit(unit(), long, data, at + 3_600_000)).toMatchObject({ startTime: at - 3_600_000, date: at - 3_600_000, endTime: at + 3_600_000 });
    expect(withUnit(unit(), long, data, at + 9_000_000)).toMatchObject({ startTime: at, endTime: at + 7_200_000 });
  });

  test('Anstrengung steht nur auf Wunsch auf dem geteilten Bild', () => {
    expect(unitTexts(unit().exercises[0], 'de', false)).not.toContain('Anstrengung 7/10');
  });

  test('bleibt beim Beenden eines Trainings erhalten, in dem sie steckt', () => {
    const done = finishWorkout(lib(), { ...unit(), id: 'x', endTime: undefined }, { now: at + 3_600_000 });
    expect(done.exercises[0]).toMatchObject({ sportId: 'sport_box', sets: [{ x_rounds: 8 }] });
  });
});

describe('Bausteine', () => {
  test('Fremdes fällt beim Lesen weg', () => {
    expect(fieldsOf([
      null, 5, { id: 'rounds', kind: 'rounds' }, { id: 'rounds', kind: 'counter', name: 'doppelt' }, { id: 'counter', kind: 'counter' }, { id: 'X Y', kind: 'grade' },
      { id: 'effort', kind: 'grade' }, { id: 'neu', kind: 'heartrate' }, { id: 'focus', kind: 'focus', options: ['a,b', 'A B', 3, ''] },
    ])).toEqual([{ id: 'rounds', kind: 'rounds' }, { id: 'focus', kind: 'focus', options: ['A B'] }]);
    expect(fieldsOf('kein Feld')).toEqual([]);
    // Geerbte Namen eines Objekts läsen sich sonst wie ein Wert.
    expect(fieldsOf([{ id: 'constructor', kind: 'rounds' }])).toEqual([]);
    expect(fieldsOf([{ id: 'a', kind: 'counter', name: 'A' }, { id: 'b', kind: 'counter', name: 'B' }])).toHaveLength(1);
  });

  test('Bearbeiten verliert nichts, was das Formular nicht zeigt', () => {
    const more = [{ id: 'neu', kind: 'heartrate' }, { id: 'tops', kind: 'counter', name: 'Tops' }];
    const sport = { ...boxing, fields: [{ id: 'rounds', kind: 'rounds', color: 'rot' }, ...boxing.fields.slice(1), ...more] };
    const shown = fieldsOf(sport.fields);
    expect(mergeFields(sport, shown)).toBe(sport.fields);
    expect(mergeFields(sport, [shown[0], { ...shown[2], name: 'Haken' }])).toEqual([{ id: 'rounds', kind: 'rounds', color: 'rot' }, { id: 'counter', kind: 'counter', name: 'Haken' }, ...more]);
    expect(mergeFields(undefined, shown)).toEqual(shown);
  });

  test('Eingaben', () => {
    const [rounds] = fieldsOf(boxing.fields);
    const km = { id: 'distance', kind: 'distance' as const, unit: 'km' as const };
    expect([valueFrom(rounds, ' 8 '), valueFrom(rounds, '8,5'), valueFrom(rounds, ''), valueFrom(rounds, '1000'), valueFrom(rounds, '0')]).toEqual([8, undefined, null, undefined, null]);
    expect([valueFrom(km, '1,5'), valueFrom(km, '0,004'), valueFrom({ id: 'grade', kind: 'grade' }, ' 6a+ ')]).toEqual([1.5, undefined, '6a+']);
  });
});

test('Laufende Einheit: Pausen zählen nicht', () => {
  let u = newUnit('a', boxing, 1000);
  u = pauseUnit(u, 11_000);
  expect(pauseUnit(u, 20_000)).toBe(u);
  expect(unitMs(u, 99_000)).toBe(10_000);
  u = resumeUnit(u, 31_000);
  expect(unitMs(u, 36_000)).toBe(15_000);
  // Uhr zurückgestellt
  expect(unitMs(u, 0)).toBe(0);
});

test('Liste: zuletzt Gemachtes oben', () => {
  const climbing = { ...boxing, id: 'c', name: 'Klettern' };
  const all = lib({ sports: [climbing, { ...boxing, id: 'a', name: 'Aikido' }, boxing], workouts: [unit()] });
  expect(sortedSports(all).map((x) => [x.sport.name, x.last?.id])).toEqual([['Boxen', 'u1'], ['Aikido', undefined], ['Klettern', undefined]]);
  expect(unitsOf(all, 'sport_box')).toHaveLength(1);
});

test('Übernehmen: Gleichnamige werden zusammengelegt', () => {
  const { added, ids } = adoptSports([{ ...boxing, id: 'gast', name: 'boxen' }, { ...boxing, id: 'neu', name: 'Judo' }], [boxing]);
  expect(added.map((x) => x.id)).toEqual(['neu']);
  const own = unitWorkout({ ...boxing, id: 'gast' }, data, span);
  expect(withSportIds(own, ids).exercises[0].sportId).toBe('sport_box');
});

test('Sicherung und Tabelle', () => {
  const file = JSON.parse(JSON.stringify(toBackup({ library: lib({ workouts: [unit()] }), body: {} })));
  const read = readBackup(file)!.library;
  expect(read.sports).toEqual([{ ...boxing, updated_at: 0 }]);
  expect(unitOf(read.workouts[0].exercises[0])).toMatchObject(data);
  file.library.sports = [{ ...boxing, name: ' ' }, { ...boxing, id: 'b', name: 'x'.repeat(99) }, { ...boxing, id: 'c', fields: 'kaputt' }];
  expect(readBackup(file)!.library.sports).toMatchObject([{ id: 'c', fields: [] }]);
  expect(toCsv(lib({ workouts: [unit()] }), 'de').split('\r\n')[1]).toMatch(/;Boxen;Boxen;time;1;N;;;;;;;3600;"8\u00a0Runden · Technik, Sparring · /);
});

describe('Konto', () => {
  const profile = { id: 'u', settings: {} };
  test('Zeile hin und zurück', () => {
    expect(toSport({ id: 'sport_box', ...fromSport(boxing), updated_at: 5 })).toEqual({ ...boxing, updated_at: 5 });
  });
  test('Ohne die Tabelle geht der übrige Abgleich weiter', async () => {
    const db = fakeDb({ profiles: [profile], workouts: [{ id: 'w', user_id: 'u', date: 1, start_time: 1, exercises: [] }] });
    const missing = (code: string) => ({ from: (table: string) => {
      const query = db.client.from(table);
      if (table === 'sports') query.range = async () => ({ data: null, error: { code } });
      return query;
    } }) as any;
    const loaded = await downloadLibrary(missing('PGRST205'), 'u');
    expect(loaded.workouts).toHaveLength(1);
    expect(loaded.sports).toBeUndefined();
    await expect(downloadLibrary(missing('57014'), 'u')).rejects.toBeTruthy();
  });
});
