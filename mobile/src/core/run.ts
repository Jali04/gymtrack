// Läufe: aus GPS-Punkten werden Strecke, Tempo und Kilometerzeiten.
// Gespeichert wird ein Lauf als gewöhnliches Training mit einer Cardio-Übung.
import { entryType, fold, isArchived } from './exercises';
import { clock, paceText } from './format';
import type { Library, Workout, WorkoutEntry } from './types';
import { uid } from './workout';

/** Zeit in Millisekunden, Breite, Länge, Genauigkeit in Metern */
export type Point = [time: number, lat: number, lon: number, accuracy: number];

/** Zwischen zwei Pausen. Ohne `to` läuft der Abschnitt noch. */
export interface Segment { from: number; to?: number }

export interface Run {
  id: string;
  startedAt: number;
  segments: Segment[];
}

/** Bleibt auf diesem Gerät, die Strecke wird nie hochgeladen. */
export interface Route {
  /** Breite und Länge, je Abschnitt */
  lines: [number, number][][];
  /** Sekunden für jeden vollen Kilometer */
  splits: number[];
}

/** Ungenauer als das: Zwischen Häusern springt der Punkt sonst über die Straße. */
const MAX_ACCURACY = 30;
/** Erst ab hier zählt eine Bewegung. Im Stehen wandert GPS einige Meter hin und her. */
const STEP = 10;
/** Schneller läuft niemand (m/s), dann ist der Punkt falsch oder es ist die U-Bahn. */
const MAX_SPEED = 10;
/** Kürzer lohnt sich kein Tempo, die ersten Meter schwanken zu stark. */
export const MIN_METERS = 100;
/** So lange ohne Bewegung oder ohne Punkte: Der Lauf ist wohl vorbei. */
export const IDLE_MS = 20 * 60_000;
/** Höchstens so viele Punkte einer Strecke bleiben auf dem Gerät. */
const MAX_POINTS = 800;

const EARTH = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Meter zwischen zwei Punkten. Für so kurze Stücke reicht die ebene Rechnung. */
export function metersBetween([, lat1, lon1]: Point, [, lat2, lon2]: Point): number {
  const x = rad(lon2 - lon1) * Math.cos(rad((lat1 + lat2) / 2));
  return Math.hypot(x, rad(lat2 - lat1)) * EARTH;
}

export const isPaused = (run: Run) => run.segments.at(-1)?.to != null;

/** Gelaufene Zeit in Millisekunden, ohne Pausen */
export const activeMs = (run: Run, now = Date.now()) =>
  run.segments.reduce((sum, { from, to }) => sum + Math.max(0, (to ?? now) - from), 0);

export const newRun = (now = Date.now()): Run => ({ id: uid(), startedAt: now, segments: [{ from: now }] });

export function pauseRun(run: Run, at = Date.now()): Run {
  if (isPaused(run)) return run;
  const { from } = run.segments.at(-1)!;
  return { ...run, segments: [...run.segments.slice(0, -1), { from, to: Math.max(from, at) }] };
}
export const resumeRun = (run: Run, now = Date.now()): Run =>
  (isPaused(run) ? { ...run, segments: [...run.segments, { from: now }] } : run);

export interface Track {
  meters: number;
  /** Sekunden für jeden vollen Kilometer */
  splits: number[];
  /** Letzte echte Bewegung, sonst der Beginn des letzten Abschnitts */
  movedAt: number;
  lines: Point[][];
}

/** Rechnet immer alles neu: Bei einem Punkt je Sekunde dauert das auch nach Stunden nur Millisekunden. */
export function trackOf(run: Run, points: Point[]): Track {
  const track: Track = { meters: 0, splits: [], movedAt: run.segments.at(-1)?.from ?? run.startedAt, lines: [] };
  let next = 0;
  let before = 0;
  let splitAt = 0;
  for (const { from, to = Infinity } of run.segments) {
    // Punkte aus einer Pause und alte aus dem Zwischenspeicher von iOS zählen nicht.
    while (next < points.length && points[next][0] < from) next++;
    let last: Point | null = null;
    const line: Point[] = [];
    for (; next < points.length && points[next][0] <= to; next++) {
      const point = points[next];
      if (point[3] > MAX_ACCURACY) continue;
      if (!last) {
        last = point;
        line.push(point);
        continue;
      }
      const seconds = (point[0] - last[0]) / 1000;
      const moved = metersBetween(last, point);
      if (moved < STEP || seconds <= 0 || moved / seconds > MAX_SPEED) continue;
      const total = track.meters + moved;
      while (total >= (track.splits.length + 1) * 1000) {
        // Der Kilometer endet irgendwo zwischen diesen beiden Punkten.
        const part = ((track.splits.length + 1) * 1000 - track.meters) / moved;
        const at = (before + last[0] - from) / 1000 + part * seconds;
        track.splits.push(Math.round(at - splitAt));
        splitAt = at;
      }
      track.meters = total;
      track.movedAt = Math.max(track.movedAt, point[0]);
      last = point;
      line.push(point);
    }
    if (line.length > 1) track.lines.push(line);
    if (to !== Infinity) before += Math.max(0, to - from);
  }
  return track;
}

/** Vergessen zu beenden oder App lange weg: ab wann der Lauf pausiert gilt. null = läuft weiter */
export function idleSince(run: Run, track: Track, now = Date.now()): number | null {
  return !isPaused(run) && now - track.movedAt > IDLE_MS ? track.movedAt : null;
}

/** Tempo in min/km als „5:30“, am Anfang leer */
export const runPace = (meters: number, seconds: number) => (meters < MIN_METERS ? '' : paceText(meters / 1000, clock(seconds)));

/** Für die Zeichnung: auf fünf Stellen gerundet (etwa 1 m) und nicht mehr Punkte als nötig. */
export function routeOf({ lines, splits }: Track): Route | null {
  const count = lines.reduce((n, line) => n + line.length, 0);
  if (!count) return null;
  const every = Math.ceil(count / MAX_POINTS);
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  return {
    splits,
    lines: lines.map((line) => line.filter((_, i) => i % every === 0 || i === line.length - 1).map(([, lat, lon]) => [round(lat), round(lon)])),
  };
}

/* ---- Als Training speichern ---- */

const RUN_NAMES = ['laufen', 'joggen', 'running', 'lauf', 'run', 'jogging'];
const CUSTOM_NAME = 'Laufen';

/** Die eigene Laufübung, damit Verlauf und Bestwerte zusammenbleiben. Ohne eine bleibt es ein freier Eintrag. */
function runEntry(lib: Library): WorkoutEntry {
  const own = lib.exercises
    .filter((x) => RUN_NAMES.includes(fold(x.name)) && !isArchived(lib, x.id) && entryType(lib, { exId: x.id, sets: [] }) === 'cardio')
    .sort((a, b) => RUN_NAMES.indexOf(fold(a.name)) - RUN_NAMES.indexOf(fold(b.name)))[0];
  return own
    ? { exId: own.id, exName: own.name, exType: 'cardio', sets: [] }
    : { isCustom: true, customName: CUSTOM_NAME, customCategory: 'Cardio', exType: 'cardio', sets: [] };
}

export interface FinishedRun {
  id: string;
  startTime: number;
  endTime: number;
  /** Ohne Pausen */
  seconds: number;
  meters: number;
}

/** Wie ein von Hand eingetragener Lauf: nur Strecke, Zeit und Tempo, kein Ort. */
export function runWorkout(lib: Library, run: FinishedRun, name: string, now = Date.now()): Workout {
  const km = run.meters < MIN_METERS ? null : Math.round(run.meters / 10) / 100;
  const time = clock(run.seconds);
  return {
    id: run.id,
    date: run.startTime,
    startTime: run.startTime,
    endTime: run.endTime,
    exercises: [{ ...runEntry(lib), sets: [{ km, time, pace: paceText(km, time), done: true }] }],
    templateId: null,
    templateName: name,
    domain: 'gym',
    updated_at: now,
  };
}

/** Nur Cardio und keine Vorlage: Im Verlauf zählen dann Strecke und Tempo statt der Sätze. */
export const isRun = (lib: Library, w: Workout) =>
  !w.templateId && w.exercises.length > 0 && w.exercises.every((e) => entryType(lib, e) === 'cardio' && e.sets.length > 0);

/* ---- Läufe aus Apple Health ---- */

export interface HealthRun extends FinishedRun {
  /** „Apple Watch“ oder der Name der App, die ihn aufgezeichnet hat */
  source: string;
}

/** Dieselbe Runde mit Handy und Uhr aufgezeichnet oder schon übernommen: einmal reicht. */
export function newHealthRuns(lib: Library, runs: HealthRun[]): HealthRun[] {
  const own = lib.workouts.filter((w) => w.exercises.some((e) => entryType(lib, e) === 'cardio'));
  return runs.filter((run) => !own.some((w) => {
    const end = w.endTime ?? w.startTime;
    const shared = Math.min(end, run.endTime) - Math.max(w.startTime, run.startTime);
    return shared > 0 && shared >= Math.min(end - w.startTime, run.endTime - run.startTime) / 2;
  }));
}
