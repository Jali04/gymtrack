// Läufe: aus GPS-Punkten werden Strecke, Tempo und Kilometerzeiten.
// Gespeichert wird ein Lauf als gewöhnliches Training mit einer Cardio-Übung.
import { entryName, entryType, fold, isArchived, isRunExercise, isRunName, RUN_NAMES } from './exercises';
import { clock, paceText, parseDuration, runTimeText } from './format';
import type { Library, Workout, WorkoutEntry, WorkoutSet } from './types';
import { endTimeOf, entryHasData, setHasData, uid } from './workout';

/** Zeit in Millisekunden, Breite, Länge, Genauigkeit in Metern */
export type Point = [time: number, lat: number, lon: number, accuracy: number];

/** Zwischen zwei Pausen. Ohne `to` läuft der Abschnitt noch. */
export interface Segment { from: number; to?: number }

export interface Run {
  id: string;
  startedAt: number;
  segments: Segment[];
  /** Im laufenden Training gestartet: Dort wird er eingetragen. Sonst wird er ein eigenes Training. */
  into?: RunTarget;
}

export interface RunTarget {
  workoutId: string;
  /** Kennung der Übung im laufenden Training */
  entryKey?: string;
}

/** Bleibt auf diesem Gerät, die Strecke wird nie hochgeladen. */
export interface Route {
  /** Breite und Länge, je Abschnitt */
  lines: [number, number][][];
  /** Sekunden für jeden vollen Kilometer */
  splits: number[];
  /** Lauf innerhalb eines Trainings: wann sein Satz abgehakt wurde. Daran erkennt man ihn nach dem Beenden wieder. */
  doneAt?: number;
}

/** false = der Satz zu dieser Strecke wurde später im Verlauf gelöscht */
export const hasSetFor = ({ doneAt }: Pick<Route, 'doneAt'>, { exercises }: Workout) =>
  doneAt == null || exercises.some((e) => e.sets.some((s) => s.doneAt === doneAt));

/** Ungenauer als das: Zwischen Häusern springt der Punkt sonst über die Straße. */
const MAX_ACCURACY = 30;
/** Erst ab hier zählt eine Bewegung. Im Stehen wandert GPS einige Meter hin und her. */
const STEP = 10;
/** Schneller läuft niemand (m/s), dann ist der Punkt falsch oder es ist die U-Bahn. */
export const MAX_SPEED = 10;
/** Kürzer lohnt sich kein Tempo, die ersten Meter schwanken zu stark. */
export const MIN_METERS = 100;
/** So lange ohne Bewegung oder ohne Punkte: Der Lauf ist wohl vorbei. */
export const IDLE_MS = 20 * 60_000;
/** Ist GPS die ganze Zeit zu ungenau, weiß die App nicht, ob noch jemand läuft. Dann wartet sie länger. */
const BLIND_MS = 60 * 60_000;
/** So lange muss man nachweislich stehen, damit die Zeit danach nicht mehr zählt. Eine Ampel oder ein Tunnel reicht nicht. */
const STOOD_MS = 5 * 60_000;
/** So viele zu schnelle Punkte hintereinander: neu ansetzen, der Weg dazwischen zählt nicht. */
const RESTART = 5;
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

export const newRun = (now = Date.now(), into?: RunTarget): Run => ({ id: uid(), startedAt: now, segments: [{ from: now }], ...(into && { into }) });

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
  /** Letzter Punkt, auch ein ungenauer. Ohne Punkt der Beginn des letzten Abschnitts. */
  seenAt: number;
  /** Letzter guter Punkt ohne Laufbewegung: Dann steht man wirklich oder fährt. */
  stillAt: number;
  lines: Point[][];
}

/** Rechnet immer alles neu: Bei einem Punkt je Sekunde dauert das auch nach Stunden nur Millisekunden. */
export function trackOf(run: Run, points: Point[]): Track {
  const since = run.segments.at(-1)?.from ?? run.startedAt;
  const track: Track = { meters: 0, splits: [], movedAt: since, seenAt: since, stillAt: since, lines: [] };
  let next = 0;
  let before = 0;
  let splitAt = 0;
  for (const { from, to = Infinity } of run.segments) {
    // Punkte aus einer Pause und alte aus dem Zwischenspeicher von iOS zählen nicht.
    while (next < points.length && points[next][0] < from) next++;
    let last: Point | null = null;
    let tooFast = 0;
    let line: Point[] = [];
    for (; next < points.length && points[next][0] <= to; next++) {
      const point = points[next];
      track.seenAt = Math.max(track.seenAt, point[0]);
      if (point[3] > MAX_ACCURACY) continue;
      if (!last) {
        last = point;
        line.push(point);
        continue;
      }
      const seconds = (point[0] - last[0]) / 1000;
      const moved = metersBetween(last, point);
      if (seconds <= 0) continue;
      if (moved / seconds > MAX_SPEED) {
        // Einer allein ist ein Ausreißer. Mehrere sind eine Fahrt, oder der Punkt davor war falsch.
        if (++tooFast < RESTART) continue;
        if (line.length > 1) track.lines.push(line);
        tooFast = 0;
        last = point;
        line = [point];
        track.stillAt = Math.max(track.stillAt, point[0]);
        continue;
      }
      tooFast = 0;
      // Je ungenauer die Punkte, desto weiter wandern sie auch im Stehen.
      if (moved < Math.max(STEP, point[3], last[3])) {
        track.stillAt = Math.max(track.stillAt, point[0]);
        continue;
      }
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

/**
 * Vergessen zu beenden oder App lange weg: ab wann der Lauf pausiert gilt. null = läuft weiter.
 * Zeit fällt nur weg, wenn man nach dem Laufen nachweislich stand. Auf dem Laufband oder
 * bei schlechtem Empfang bleibt sie. `alive`: Die App hat durchgehend aufgezeichnet,
 * fehlende Punkte liegen dann am Empfang und nicht an einem Neustart.
 */
export function idleSince(run: Run, { meters, movedAt, seenAt, stillAt }: Track, now = Date.now(), alive = true): number | null {
  const idle = now - movedAt;
  if (isPaused(run) || idle <= IDLE_MS) return null;
  if (stillAt - movedAt >= STOOD_MS) return meters ? movedAt : seenAt;
  if (!alive && now - seenAt > IDLE_MS) return seenAt;
  return idle > BLIND_MS ? Math.min(now, Math.max(seenAt, movedAt + BLIND_MS)) : null;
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

const CUSTOM_NAME = 'Laufen';

/** Die eigene Laufübung, damit Verlauf und Bestwerte zusammenbleiben. Ohne eine bleibt es ein freier Eintrag. */
function runEntry(lib: Library): WorkoutEntry {
  const own = lib.exercises
    .filter((x) => isRunExercise(lib, x) && !isArchived(lib, x.id))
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
function runSet({ meters, seconds }: FinishedRun): WorkoutSet {
  const km = meters < MIN_METERS ? null : Math.round(meters / 10) / 100;
  const time = clock(seconds);
  return { km, time, pace: paceText(km, time), done: true };
}

export function runWorkout(lib: Library, run: FinishedRun, name: string, now = Date.now()): Workout {
  // Apple Health liefert Bruchteile von Millisekunden, die Datenbank nimmt nur ganze Zahlen.
  const [startTime, endTime] = [Math.round(run.startTime), Math.round(run.endTime)];
  return {
    id: run.id,
    date: startTime,
    startTime,
    endTime,
    exercises: [{ ...runEntry(lib), sets: [runSet(run)] }],
    templateId: null,
    templateName: name,
    domain: 'gym',
    updated_at: now,
  };
}

export const isRunEntry = (lib: Library, e: WorkoutEntry) => entryType(lib, e) === 'cardio' && isRunName(entryName(lib, e));

/** Der nächste offene Abschnitt einer Laufübung, -1 = keiner */
export const openRunSet = (e: WorkoutEntry) => e.sets.findIndex((s) => !s.done && !setHasData(s));

/**
 * Trägt den Lauf in den nächsten offenen Satz des laufenden Trainings ein, sonst in einen neuen.
 * Eingetragenes bleibt stehen. Wurde die Übung gelöscht oder getauscht, nimmt er eine andere Laufübung
 * oder legt eine an. Die Kennung des Satzes ist die des Laufs: So steht er auch nach einem Absturz nur einmal da.
 */
export function placeRun(lib: Library, current: Workout, run: FinishedRun, into: RunTarget): Workout {
  if (current.exercises.some((e) => e.sets.some((s) => s.key === run.id))) return current;
  const set: WorkoutSet = { ...runSet(run), doneAt: Math.round(run.endTime), key: run.id };
  const byKey = current.exercises.findIndex((e) => !!e.key && e.key === into.entryKey);
  const at = byKey >= 0 ? byKey : current.exercises.findIndex((e) => isRunEntry(lib, e));
  if (at < 0) return { ...current, exercises: [...current.exercises, { ...runEntry(lib), key: uid(), sets: [set] }] };
  const entry = current.exercises[at];
  const open = openRunSet(entry);
  const sets = open < 0 ? [...entry.sets, set] : entry.sets.map((s, i) => (i === open ? { ...s, ...set } : s));
  return { ...current, exercises: current.exercises.map((e, i) => (i === at ? { ...entry, sets } : e)) };
}

/** Ein einzelner Lauf ohne Vorlage: Im Verlauf zählen dann Strecke und Tempo statt der Sätze. */
export const isRun = (lib: Library, { templateId, exercises: [e, ...more] }: Workout) =>
  !templateId && !!e && !more.length && e.sets.length === 1 && !!(e.sets[0].km || e.sets[0].time)
  && isRunEntry(lib, e);

/* ---- Läufe aus Apple Health ---- */

/** So nennt modules/movement jede Uhr. */
const WATCH = 'Apple Watch';

export interface HealthRun extends FinishedRun {
  /** WATCH oder der Name der App, die ihn aufgezeichnet hat */
  source: string;
}

type Span = { startTime: number; endTime: number };
/** Weicht um mehr als ein Viertel ab. Ohne Angabe lässt sich nichts vergleichen. */
const differs = (a: number, b: number) => a > 0 && b > 0 && Math.abs(a - b) > Math.max(a, b) / 4;
/**
 * Ein von Hand eingetragener Lauf hat keine echte Uhrzeit. Passen weder Strecke noch Dauer, ist es ein anderer Lauf.
 * Man erkennt ihn daran, dass zwischen Anfang und Ende auf die Millisekunde genau seine Dauer liegt.
 * Aufgezeichnete Läufe haben echte Zeiten, dort zählt nur die Überschneidung.
 */
const otherRun = ({ startTime, endTime, set }: Span & { set: WorkoutSet | null }, run: HealthRun) => {
  const seconds = parseDuration(runTimeText(String(set?.time ?? '')) ?? '') ?? 0;
  if (!set || endTime - startTime !== seconds * 1000) return false;
  return differs(seconds, run.seconds) && (!Number(set.km) || differs(Number(set.km), run.meters / 1000));
};

const sameTime = (a: Span, b: Span) => {
  const shared = Math.min(a.endTime, b.endTime) - Math.max(a.startTime, b.startTime);
  return shared > 0 && shared >= Math.min(a.endTime - a.startTime, b.endTime - b.startTime) / 2;
};

/** Dieselbe Runde mit Handy, Uhr oder einer anderen App aufgezeichnet oder schon übernommen: einmal reicht. */
export function newHealthRuns(lib: Library, runs: HealthRun[], current: Workout | null = null, now = Date.now()): HealthRun[] {
  const own = [...lib.workouts, ...(current ? [{ ...current, endTime: endTimeOf(current, now) }] : [])]
    .filter((w) => w.exercises.some((e) => entryType(lib, e) === 'cardio' && entryHasData(e)))
    .map((w) => ({ startTime: w.startTime, endTime: w.endTime ?? w.startTime, set: isRun(lib, w) ? w.exercises[0].sets[0] : null }));
  const found: HealthRun[] = [];
  // Die Uhr misst am genauesten, sie geht vor.
  for (const run of [...runs].sort((a, b) => Number(b.source === WATCH) - Number(a.source === WATCH))) {
    if (!own.some((x) => sameTime(x, run) && !otherRun(x, run)) && !found.some((x) => sameTime(x, run))) found.push(run);
  }
  return found;
}
