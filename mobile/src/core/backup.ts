// Sicherung als Datei: schreiben, und eigene sowie die der Web-App lesen.
// Eine Datei kann von überall kommen. Alles daraus läuft durch dieselben
// Übersetzer wie Zeilen aus der Datenbank, Kaputtes fällt weg.
import { AGE_RANGE, type BodyData } from './calorie-goal';
import { ownRow, rowTo, type EditableTypes } from './edits';
import { absencesOf, dayKey } from './ease';
import { emptyLibrary, entryName, entryType, START_EXERCISES } from './exercises';
import type { Lang, Unit } from './format';
import { GOALS_ID, toMealPlan, toProfile, type Row } from './rows';
import type { Library, Workout } from './types';

export interface Backup {
  library: Library;
  body: Partial<BodyData>;
  unit?: Unit;
}

const APP = 'DSCPLN';
const LISTS = ['exercises', 'templates', 'programs', 'workouts', 'measurements', 'supplements', 'supplement_log', 'nutrition_logs', 'nutrition_goals', 'food_library'] as const;
type List = (typeof LISTS)[number];

/** `account`: was nur im Konto liegt und die App sonst nicht braucht */
export const toBackup = ({ library, body, unit }: Backup, account?: unknown, now = new Date()) =>
  ({ app: APP, version: 1, exportedAt: now.toISOString(), unit, body, library, ...(account ? { account } : {}) });

const isMap = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const maps = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isMap) : []);
const DAY = /^\d{4}-\d\d-\d\d$/;
/** Die Web-App schrieb Zeiten früher auch als Text. */
const ms = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' ? Number(v) || Date.parse(v) || 0 : 0);
const positive = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n > 0;

const simple = (o: Row): Row => Object.fromEntries(Object.entries(o).filter(([, v]) => v === null || typeof v !== 'object'));
function cleanWorkout(w: Workout): Workout {
  return {
    ...w,
    exercises: maps(w.exercises).map((e) => ({
      ...simple(e),
      ...(e.exId != null && { exId: String(e.exId) }),
      ...(isMap(e.eased) && { eased: simple(e.eased) }),
      ...(e.hiitSets != null && { hiitSets: maps(e.hiitSets).map(simple) }),
      sets: maps(e.sets).map(simple),
    }) as Workout['exercises'][number]),
  };
}

const VALID: { [K in List]: (x: EditableTypes[K]) => boolean } = {
  exercises: (x) => !!x.name.trim(),
  templates: (x) => !!x.name.trim(),
  programs: (x) => !!x.name.trim(),
  workouts: (x) => positive(x.date) && positive(x.startTime),
  measurements: (x) => positive(x.date) && positive(x.weight),
  supplements: (x) => !!x.name.trim(),
  supplement_log: (x) => DAY.test(x.date) && !!x.suppId,
  nutrition_logs: (x) => DAY.test(x.date) && !!x.entry.name,
  nutrition_goals: (x) => x.goals.calories > 0,
  food_library: (x) => !!x.name.trim(),
};

function read<K extends List>(table: K, raw: unknown, toRow: (x: Row) => Row): EditableTypes[K][] {
  const seen = new Set<string>();
  return maps(raw).flatMap((x): EditableTypes[K][] => {
    try {
      const row = toRow(x);
      if (row.id == null || row.id === '' || seen.has(String(row.id))) return [];
      const item = rowTo(table, row);
      if (!VALID[table](item)) return [];
      seen.add(String(row.id));
      return [table === 'workouts' ? cleanWorkout(item as Workout) as EditableTypes[K] : item];
    } catch {
      return [];
    }
  });
}

/** Feldnamen der Web-App (js/sync.js, toDb) */
const FROM_WEB: { [K in List]?: (x: Row) => Row } = {
  templates: (x) => ({ ...x, exercise_ids: x.exerciseIds }),
  programs: (x) => ({ ...x, in_order: x.inOrder }),
  workouts: (x) => ({ ...x, start_time: ms(x.startTime) || ms(x.date), end_time: ms(x.endTime) || null, date: ms(x.date) || ms(x.startTime), template_id: x.templateId, template_name: x.templateName }),
  measurements: (x) => ({ ...x, date: ms(x.date) }),
  supplements: (x) => ({
    ...x, time: x.timeOfDay ?? x.time, unit: x.dosageUnit ?? x.unit, supply: x.supplySize,
    weekdays: { days: x.frequencyDays, frequencyValue: x.frequencyValue, lastRefillTakenCount: x.lastRefillTakenCount, createdAt: ms(x.createdAt), color: x.color, notes: x.notes, scoopSize: x.scoopSize, pausePeriods: maps(x.pausePeriods) },
  }),
  supplement_log: (x) => ({ ...x, id: x.id ?? `${x.supId}_${x.date}`, supp_id: x.supId }),
  nutrition_logs: (x) => ({ ...x, time_of_day: x.timeOfDay ?? 'snack', logged_amount: x.loggedAmount, logged_unit: x.loggedUnit ?? 'g' }),
  food_library: (x) => ({ ...x, serving_size: x.servingSize, is_custom: x.isCustom }),
};
const WEB_NAME: Partial<Record<List, string>> = { supplement_log: 'supplementLog', nutrition_logs: 'nutritionLog', food_library: 'foodLibrary' };

const inRange = (v: unknown, min: number, max: number) => (typeof v === 'number' && v >= min && v <= max ? v : undefined);

function bodyOf(raw: unknown): Partial<BodyData> {
  if (!isMap(raw)) return {};
  const found = { height: inRange(raw.height, 100, 250), age: inRange(raw.age, ...AGE_RANGE), weight: inRange(raw.weight, 20, 400) };
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v != null));
}

/** Aus einer alten Datei soll niemand heute krankgemeldet sein: Ein offener Zeitraum endet mit ihr. */
function closed(library: Library, exportedAt: number, now: number): Library {
  const absences = absencesOf(library).flatMap((a) => {
    if (a.to || (exportedAt && now - exportedAt < 2 * 86_400_000)) return [a];
    const to = exportedAt ? dayKey(exportedAt) : '';
    return to >= a.from ? [{ ...a, to }] : [];
  });
  return { ...library, profile: { ...library.profile, weekStatus: { absences } } };
}

/** null, wenn das keine Sicherung von DSCPLN ist */
export function readBackup(raw: unknown, now = Date.now()): Backup | null {
  if (!isMap(raw)) return null;
  const own = raw.app === APP && isMap(raw.library);
  const source = own ? raw.library : raw;
  if (!Array.isArray(source.exercises) || !Array.isArray(source.workouts)) return null;
  const list = <K extends List>(table: K) => read(table, source[own ? table : WEB_NAME[table] ?? table], own ? (x) => ownRow(table, x) : FROM_WEB[table] ?? ((x) => x));
  const settings = own ? source.profile?.settings : source.settings;
  const profile = own
    ? toProfile({ ...source.profile, active_program_id: source.profile?.activeProgramId, exercise_flags: source.profile?.exerciseFlags, custom_categories: source.profile?.customCategories, week_status: source.profile?.weekStatus })
    : toProfile({ active_program_id: source.activeProgram?.id, exercise_flags: source.exerciseFlags, custom_categories: source.customCategories, week_status: source.weekStatus, settings });
  const goals = own ? list('nutrition_goals') : read('nutrition_goals', [source.nutritionGoals], (x) => ({ ...x, id: GOALS_ID }));
  return {
    library: closed({
      ...emptyLibrary(),
      exercises: list('exercises'), templates: list('templates'), programs: list('programs'), workouts: list('workouts'), profile,
      measurements: list('measurements'), supplements: list('supplements'), supplement_log: list('supplement_log'),
      nutrition_logs: list('nutrition_logs'), nutrition_goals: goals, food_library: list('food_library'),
      meal_plans: maps(own ? source.meal_plans : source.mealPlans).map((x) => toMealPlan({ ...x, sort_order: x.order ?? x.sortOrder })),
    }, own ? ms(raw.exportedAt) : 0, now),
    body: bodyOf(own ? raw.body : source.nutritionGoals),
    unit: [raw.unit, settings?.unit].find((x) => x === 'kg' || x === 'lbs'),
  };
}

/** Was beim Einlesen gebraucht wird. Unveränderte Startübungen, die niemand benutzt, sollen Gelöschtes nicht zurückbringen. */
export const usedExercises = ({ exercises, templates, workouts, profile }: Library): Set<string> => new Set([
  ...exercises.filter((x) => !START_EXERCISES.some((y) => y.id === x.id && y.name === x.name)).map((x) => x.id),
  ...Object.keys(profile.exerciseFlags),
  ...templates.flatMap((x) => x.exerciseIds),
  ...workouts.flatMap((w) => w.exercises.flatMap((e) => e.exId ?? [])),
]);

/** So viele Einträge kennt die Sammlung. Zum Vergleich vor und nach dem Einlesen. */
export const sizeOf = (library: Library) => LISTS.reduce((n, table) => n + (library[table]?.length ?? 0), 0);

/* ---- Trainings als Tabelle ---- */

const HEAD = {
  de: ['Datum', 'Uhrzeit', 'Training', 'Übung', 'Typ', 'Satz', 'Satzart', 'kg', 'Wdh', 'RPE', 'km', 'Zeit', 'Minuten', 'Sekunden'],
  en: ['Date', 'Time', 'Workout', 'Exercise', 'Type', 'Set', 'Set type', 'kg', 'Reps', 'RPE', 'km', 'Duration', 'Minutes', 'Seconds'],
};

/** Eine Zeile je Satz, älteste zuerst. Strichpunkt und BOM, damit Excel die Datei gleich richtig öffnet. */
export function toCsv(library: Library, lang: Lang): string {
  const cell = (v: unknown) => {
    if (v == null) return '';
    if (typeof v === 'number') return lang === 'de' ? String(v).replace('.', ',') : String(v);
    // Ein Name, der mit = beginnt, wäre in Excel eine Formel.
    const s = String(v).replace(/^[=+\-@\t\r]/, "'$&");
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const two = (n: number) => String(n).padStart(2, '0');
  const rows = [...library.workouts].sort((a, b) => a.startTime - b.startTime).flatMap((w) => {
    const d = new Date(w.startTime);
    const day = lang === 'de' ? `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}` : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    return w.exercises.flatMap((e) => e.sets.map((s, i) => [
      day, `${two(d.getHours())}:${two(d.getMinutes())}`, w.templateName, entryName(library, e), entryType(library, e), i + 1, s.type ?? 'N',
      s.weight, s.reps, s.rpe, s.km, s.time || null, s.minutes, s.secs,
    ]));
  });
  return `\uFEFF${[HEAD[lang], ...rows].map((r) => r.map(cell).join(';')).join('\r\n')}`;
}
