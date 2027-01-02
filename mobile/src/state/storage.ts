// Lokale Ablage. Jedes Konto hat einen eigenen Bereich ("scope"), damit sich
// Daten verschiedener Konten auf einem Gerät nie mischen.
import type { Products } from '../core/open-food';
import type { BodyData } from '../core/calorie-goal';
import type { Edit } from '../core/edits';
import type { IntervalPlan } from '../core/intervals';
import type { Photo } from '../core/photos';
import type { Route, Run } from '../core/run';
import { mergeSteps, type StepDays } from '../core/steps';
import type { LiveUnit } from '../core/sports';
import type { Library, Workout, WorkoutSet } from '../core/types';
import type { RestTimer } from '../core/rest';
import type { Lang, Unit } from '../core/format';
import { kv } from '../lib/kv';

export const GUEST = 'guest';

/** Zu welchem Training eine Strecke gehört */
const workoutOf = (routeId: string) => routeId.split('/')[0];

/** Seiten im Tab „Training“, in der Reihenfolge des Umschalters */
export const TRAINING_VIEWS = ['gym', 'run', 'lab'] as const;
export type TrainingView = (typeof TRAINING_VIEWS)[number];

/** Kilometerzeiten je Strecke, nur im Arbeitsspeicher */
const splits = new Map<string, Pick<Route, 'splits' | 'doneAt'>>();

export interface Prefs {
  lang?: Lang;
  /** Hell oder dunkel, sonst wie das Handy */
  appearance?: 'light' | 'dark';
  unit?: Unit;
  /** Eigene Pause für alle Übungen; null = passend zur Übung */
  restSec?: number | null;
  /** Gewählte Stange je Übung, Schlüssel "kg:<Übung>" oder "lbs:<Übung>" */
  bars?: Record<string, number>;
  /** Vorhandene Scheiben, wenn hier selbst ausgewählt */
  plates?: Partial<Record<Unit, number[]>>;
  /** Zuletzt selbst eingestellte Intervalle */
  intervals?: IntervalPlan;
  /** Pause nach jedem Satz starten. Ohne Wahl hier gilt die Einstellung aus der Web-App. */
  restTimer?: boolean;
  restSound?: boolean;
  /** Konten, in denen jemand genau die Startwerte der Web-App als Richtwerte gespeichert hat */
  startGoalsChosen?: string[];
  /** Nach jedem Satz fragen, wie viele Wiederholungen noch gegangen wären */
  effort?: boolean;
  /** Fotos nur nach Face ID oder Code zeigen, an, solange hier nichts steht */
  photoLock?: boolean;
  /** Farbiger Rand bei Krank, Urlaub und Deload, an, solange hier nichts steht */
  modeFrame?: boolean;
  /** Eiweißwoche im Tab „Ernährung“, an, solange hier nichts steht */
  proteinWeek?: boolean;
  /** Figur der Muskelkarte, sonst der Mann */
  figure?: 'male' | 'female';
  /** Zuletzt gewählte Seite im Tab „Training“, sonst „Gym“ */
  trainingView?: TrainingView;
  /** Startseite gesehen */
  welcomed?: boolean;
}

/** Woher die Schritte kommen: Apple Health oder der Schrittzähler des iPhones */
export type StepSource = 'health' | 'phone';

function read<T>(key: string, fallback: T): T {
  const raw = kv.get(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Nicht lesbar: beiseitelegen statt überschreiben, damit nichts verloren geht.
    // Die Kontokopie lässt sich neu laden, die Angaben im Rechner sind schnell wieder eingetippt.
    if (!/^(library|body|products|route):/.test(key)) kv.set(`broken:${key}`, raw);
    return fallback;
  }
}

function write(key: string, value: unknown) {
  if (value == null) kv.remove(key);
  else kv.set(key, JSON.stringify(value));
}

export const storage = {
  scope: () => read<string>('scope', GUEST),
  saveScope: (scope: string) => write('scope', scope),

  prefs: () => read<Prefs>('prefs', {}),
  savePrefs: (prefs: Prefs) => write('prefs', prefs),

  /** Kopie der Daten aus dem Konto. Darf jederzeit gelöscht werden. */
  library: (scope: string) => read<Library | null>(`library:${scope}`, null),
  saveLibrary: (scope: string, library: Library | null) => write(`library:${scope}`, library),

  /** Trainings, die nur auf diesem Gerät liegen (ohne Konto oder noch nicht hochgeladen). */
  localWorkouts: (scope: string) => read<Workout[]>(`local:${scope}`, []),
  saveLocalWorkouts: (scope: string, workouts: Workout[]) => write(`local:${scope}`, workouts),

  /** Änderungen an Vorlagen, die noch nicht im Konto sind. Ohne Konto bleiben sie hier. */
  edits: (scope: string) => read<Edit[]>(`edits:${scope}`, []),
  saveEdits: (scope: string, edits: Edit[]) => write(`edits:${scope}`, edits.length ? edits : null),

  /** Letzte Angaben im Rechner für Richtwerte. Sie verlassen das Gerät nicht. */
  body: (scope: string) => read<Partial<BodyData>>(`body:${scope}`, {}),
  saveBody: (scope: string, body: Partial<BodyData> | null) => write(`body:${scope}`, body),

  /** Welches eigene Lebensmittel zu welchem Barcode gehört. Bleibt auf dem Gerät. */
  products: (scope: string) => read<Products>(`products:${scope}`, {}),
  saveProducts: (scope: string, products: Products | null) => write(`products:${scope}`, products),

  /** Fortschrittsfotos ohne die Bilder selbst. Es gibt sie nur hier, auch nach dem Abmelden. */
  photos: (scope: string) => read<Photo[]>(`photos:${scope}`, []),
  savePhotos: (scope: string, photos: Photo[]) => write(`photos:${scope}`, photos.length ? photos : null),

  /** Gelöschte Konten, deren Fotos sich noch nicht entfernen ließen */
  photoTrash: () => read<string[]>('photoTrash', []),
  savePhotoTrash: (scopes: string[]) => write('photoTrash', scopes.length ? scopes : null),

  /** Ausgeblendete Hinweise im Fortschritt und bis wann */
  hints: (scope: string) => read<Record<string, number>>(`hints:${scope}`, {}),
  saveHints: (scope: string, hints: Record<string, number> | null) => write(`hints:${scope}`, hints),

  /** War Claude zuletzt verbunden? Nur für die Anzeige, solange das Konto nicht erreichbar ist. */
  claude: (scope: string) => read<boolean>(`claude:${scope}`, false),
  saveClaude: (scope: string, connected: boolean) => write(`claude:${scope}`, connected || null),

  /** Link zur eigenen Playlist. Er wird nie hochgeladen und steht nur in einer selbst gespeicherten Sicherung. */
  music: (scope: string) => {
    const link = read<unknown>(`music:${scope}`, null);
    return typeof link === 'string' ? link : '';
  },
  saveMusic: (scope: string, link: string) => write(`music:${scope}`, link || null),

  /** Schritte: gewählte Quelle und die Tage vom Schrittzähler, iOS vergisst sie nach einer Woche. Nichts davon wird hochgeladen. */
  stepSource: (scope: string) => read<StepSource | null>(`stepSource:${scope}`, null),
  saveStepSource: (scope: string, source: StepSource | null) => write(`stepSource:${scope}`, source),
  steps: (scope: string) => read<StepDays>(`steps:${scope}`, {}),
  saveSteps: (scope: string, days: StepDays | null) => write(`steps:${scope}`, days),

  /** Lauf, der gerade aufgezeichnet wird. Die Punkte dazu liegen in modules/movement. */
  run: (scope: string) => read<Run | null>(`run:${scope}`, null),
  saveRun: (scope: string, run: Run | null) => {
    const others = read<string[]>('runScopes', []).filter((x) => x !== scope);
    const scopes = run ? [...others, scope] : others;
    write('runScopes', scopes.length ? scopes : null);
    write(`run:${scope}`, run);
  },
  /** Laufende und pausierte Läufe aller Konten auf diesem Gerät */
  runIds: () => read<string[]>('runScopes', []).flatMap((scope) => storage.run(scope)?.id ?? []),

  /**
   * Gelaufene Strecken. Kennung: die des Trainings, bei einem Lauf innerhalb eines Trainings „Training/Lauf“.
   * Sie verlassen das Gerät nie, auch nicht mit einer Sicherung.
   */
  routesOf: (scope: string, workoutId: string) =>
    read<string[]>(`routes:${scope}`, []).filter((id) => workoutOf(id) === workoutId).flatMap((id) => storage.route(scope, id) ?? []),
  /** Kilometerzeiten aller Strecken auf diesem Gerät. Die vielen Punkte dazu werden je Strecke nur einmal gelesen. */
  routes: (scope: string) =>
    read<string[]>(`routes:${scope}`, []).flatMap((id) => {
      const key = `route:${scope}:${id}`;
      let route = splits.get(key);
      if (!route) {
        const full = storage.route(scope, id);
        if (!full) return [];
        route = { splits: full.splits, doneAt: full.doneAt };
        splits.set(key, route);
      }
      return [{ workoutId: workoutOf(id), route }];
    }),
  route: (scope: string, id: string) => read<Route | null>(`route:${scope}:${id}`, null),
  saveRoute: (scope: string, id: string, route: Route | null) => {
    if (!route) return;
    // Erst ins Verzeichnis: So findet forget auch eine Strecke, bei der etwas dazwischenkam.
    write(`routes:${scope}`, [...new Set([...read<string[]>(`routes:${scope}`, []), id])]);
    splits.delete(`route:${scope}:${id}`);
    write(`route:${scope}:${id}`, route);
  },
  /** Entfernt die Strecken aller Trainings, die es nicht mehr gibt. */
  keepRoutes: (scope: string, keep: (workoutId: string, route: Route) => boolean) =>
    storage.filterRoutes(scope, (id) => {
      const route = storage.route(scope, id);
      return !!route && keep(workoutOf(id), route);
    }),
  /**
   * Beim Beenden: Läufe, deren Satz im Training gelöscht wurde, brauchen auch keine Strecke.
   * Die Kennungen der Sätze fallen gleich weg, deshalb merkt sich die Strecke, wann ihr Satz abgehakt wurde.
   */
  keepRunsIn: (scope: string, workoutId: string, sets: WorkoutSet[]) =>
    storage.filterRoutes(scope, (id) => {
      if (!id.startsWith(`${workoutId}/`)) return true;
      const set = sets.find((s) => `${workoutId}/${s.key}` === id);
      const route = storage.route(scope, id);
      if (set?.doneAt && route) storage.saveRoute(scope, id, { ...route, doneAt: set.doneAt });
      return !!set;
    }),
  filterRoutes: (scope: string, keep: (id: string) => boolean) => {
    const all = read<string[]>(`routes:${scope}`, []);
    const kept = all.filter(keep);
    if (kept.length === all.length) return;
    all.filter((id) => !kept.includes(id)).forEach((id) => {
      splits.delete(`route:${scope}:${id}`);
      kv.remove(`route:${scope}:${id}`);
    });
    write(`routes:${scope}`, kept.length ? kept : null);
  },
  /** Beim Übernehmen ins Konto: Strecken, Schritte und Quelle ziehen mit um. */
  hasMovement: (scope: string) => read<string[]>(`routes:${scope}`, []).length > 0 || Object.keys(storage.steps(scope)).length > 0,
  moveMovement: (from: string, to: string) => {
    for (const id of read<string[]>(`routes:${from}`, [])) storage.saveRoute(to, id, storage.route(from, id));
    storage.filterRoutes(from, () => false);
    const days = storage.steps(from);
    if (Object.keys(days).length) storage.saveSteps(to, mergeSteps(storage.steps(to), days));
    storage.saveSteps(from, null);
    if (!storage.stepSource(to)) storage.saveStepSource(to, storage.stepSource(from));
    storage.saveStepSource(from, null);
  },

  current: (scope: string) => read<Workout | null>(`current:${scope}`, null),
  saveCurrent: (scope: string, workout: Workout | null) => write(`current:${scope}`, workout),

  /** Laufende Einheit einer eigenen Sportart */
  unit: (scope: string) => read<LiveUnit | null>(`unit:${scope}`, null),
  saveUnit: (scope: string, unit: LiveUnit | null) => write(`unit:${scope}`, unit),

  rest: () => read<RestTimer | null>('rest', null),
  saveRest: (rest: RestTimer | null) => write('rest', rest),

  /** Entfernt alles, was zu diesem Konto auf dem Gerät liegt. Nur nach dem Löschen des Kontos. */
  forget: (scope: string) => {
    storage.saveRun(scope, null);
    storage.filterRoutes(scope, () => false);
    for (const kind of ['library', 'local', 'edits', 'body', 'products', 'hints', 'current', 'sync', 'photos', 'claude', 'music', 'stepSource', 'steps', 'run', 'routes', 'unit']) {
      kv.remove(`${kind}:${scope}`);
      kv.remove(`broken:${kind}:${scope}`);
    }
  },

  /** Für die Sicherung: was außer Bibliothek und Rechner noch auf dem Gerät liegt */
  others: (scope: string) => {
    const keys = [`current:${scope}`, `unit:${scope}`, `products:${scope}`, `hints:${scope}`, `steps:${scope}`, `music:${scope}`, 'prefs', ...['local', 'edits', 'current', 'unit'].map((kind) => `broken:${kind}:${scope}`)];
    // Ohne Konto Entstandenes, das noch niemand übernommen hat
    if (scope !== GUEST) keys.push(`local:${GUEST}`, `edits:${GUEST}`);
    return Object.fromEntries(keys.flatMap((key) => {
      const raw = kv.get(key);
      return raw == null ? [] : [[key.replace(`:${scope}`, ''), key.startsWith('broken:') ? raw : read<unknown>(key, null)]];
    }));
  },

  lastSync: (scope: string) => read<number | null>(`sync:${scope}`, null),
  saveLastSync: (scope: string, at: number | null) => write(`sync:${scope}`, at),
};
