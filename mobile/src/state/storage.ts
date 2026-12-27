// Lokale Ablage. Jedes Konto hat einen eigenen Bereich ("scope"), damit sich
// Daten verschiedener Konten auf einem Gerät nie mischen.
import type { Products } from '../core/open-food';
import type { BodyData } from '../core/calorie-goal';
import type { Edit } from '../core/edits';
import type { IntervalPlan } from '../core/intervals';
import type { Photo } from '../core/photos';
import type { Library, Workout } from '../core/types';
import type { RestTimer } from '../core/rest';
import type { Lang, Unit } from '../core/format';
import { kv } from '../lib/kv';

export const GUEST = 'guest';

export interface Prefs {
  lang?: Lang;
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
  /** Figur der Muskelkarte, sonst der Mann */
  figure?: 'male' | 'female';
  /** Startseite gesehen */
  welcomed?: boolean;
}

function read<T>(key: string, fallback: T): T {
  const raw = kv.get(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Nicht lesbar: beiseitelegen statt überschreiben, damit nichts verloren geht.
    // Die Kontokopie lässt sich neu laden, die Angaben im Rechner sind schnell wieder eingetippt.
    if (!/^(library|body|products):/.test(key)) kv.set(`broken:${key}`, raw);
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

  current: (scope: string) => read<Workout | null>(`current:${scope}`, null),
  saveCurrent: (scope: string, workout: Workout | null) => write(`current:${scope}`, workout),

  rest: () => read<RestTimer | null>('rest', null),
  saveRest: (rest: RestTimer | null) => write('rest', rest),

  /** Entfernt alles, was zu diesem Konto auf dem Gerät liegt. Nur nach dem Löschen des Kontos. */
  forget: (scope: string) => {
    for (const kind of ['library', 'local', 'edits', 'body', 'products', 'hints', 'current', 'sync', 'photos', 'claude']) {
      kv.remove(`${kind}:${scope}`);
      kv.remove(`broken:${kind}:${scope}`);
    }
  },

  /** Für die Sicherung: was außer Bibliothek und Rechner noch auf dem Gerät liegt */
  others: (scope: string) => {
    const keys = [`current:${scope}`, `products:${scope}`, `hints:${scope}`, 'prefs', ...['local', 'edits', 'current'].map((kind) => `broken:${kind}:${scope}`)];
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
