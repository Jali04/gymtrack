// Sicherung als Datei: schreiben, und eigene sowie die der Web-App lesen.
// Eine Datei kann von überall kommen. Alles daraus läuft durch dieselben
// Übersetzer wie Zeilen aus der Datenbank, Kaputtes fällt weg.
import { ACTIVITIES, AGE_RANGE, AIMS, type BodyData } from './calorie-goal';
import { ownRow, rowTo, type EditableTypes } from './edits';
import { absencesOf, dayKey, lastDay } from './ease';
import { EX_TYPES, type ExerciseFlags, type Library, type Workout } from './types';
import { emptyLibrary, entryName, entryType, nameIn, START_EXERCISES } from './exercises';
import type { Lang, Unit } from './format';
import { hasPlanText } from './nutrition';
import { fieldsOf, isSportEntry, MAX_NAME, unitTexts } from './sports';
import { MAX_STOCK } from './supplements';
import { GOALS_ID, toProfile, type Row } from './rows';

export interface Backup {
  library: Library;
  body: Partial<BodyData>;
  unit?: Unit;
}

const APP = 'DSCPLN';
const LISTS = ['exercises', 'templates', 'programs', 'workouts', 'measurements', 'supplements', 'supplement_log', 'nutrition_logs', 'nutrition_goals', 'food_library', 'meal_plans', 'sports'] as const;
type List = (typeof LISTS)[number];

/** `account`: was nur im Konto liegt, `device`: was sonst noch auf dem Gerät liegt. Eingelesen wird beides nicht. */
export const toBackup = ({ library, body, unit }: Backup, { account, device }: { account?: unknown; device?: unknown } = {}, now = new Date()) =>
  ({ app: APP, version: 1, exportedAt: now.toISOString(), unit, body, library, ...(account ? { account } : {}), ...(device ? { device } : {}) });

const isMap = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const maps = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isMap) : []);
const DAY = /^\d{4}-\d\d-\d\d$/;
/** Die Web-App schrieb Zeiten früher auch als Text. */
const ms = (v: unknown): number => Math.round(typeof v === 'number' ? v : typeof v === 'string' ? Number(v) || Date.parse(v) || 0 : 0);
/** Die Datenbank nimmt nur ganze Millisekunden, und ab dem Jahr 2100 ist es ein Fehler. */
const isTime = (n: unknown) => Number.isInteger(n) && (n as number) > 0 && (n as number) < 4_102_444_800_000;
const upTo = (max: number, ...values: unknown[]) => values.every((n) => typeof n === 'number' && n >= 0 && n <= max);

const isPlain = (v: unknown) => v === null || (typeof v === 'number' ? Number.isFinite(v) : typeof v !== 'object');
/** Damit rechnet die App als Text, eine Zahl an dieser Stelle wäre auch ein Absturz. */
const TEXT = ['name', 'category', 'note', 'notes', 'templateName', 'customName', 'customCategory', 'exName', 'supersetGroup', 'time', 'pace', 'sportId', 'sportIcon', 'sportFields'];
const asText = (k: string, v: unknown) => (v != null && TEXT.includes(k) ? String(v) : v);
const simple = (o: Row): Row => Object.fromEntries(Object.entries(o).filter(([, v]) => isPlain(v)).map(([k, v]) => [k, asText(k, v)]));
/** Alles, was in der App Text oder Zahl ist. Ein Objekt an dieser Stelle ließe die Seite abstürzen. */
const flat = <T extends object>(item: T, ...nested: (keyof T)[]): T =>
  Object.fromEntries(Object.entries(item).map(([k, v]) => [k, nested.includes(k as keyof T) ? v : isPlain(v) ? asText(k, v) : null])) as T;
const texts = (o: Row) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && isPlain(v)).map(([k, v]) => [k, String(v)]));
function cleanWorkout(w: Workout): Workout {
  return {
    ...flat(w, 'exercises'),
    exercises: maps(w.exercises).map(({ exType, ...e }) => ({
      ...simple(e),
      ...(EX_TYPES.includes(exType) && { exType }),
      ...(e.exId != null && { exId: String(e.exId) }),
      ...(isMap(e.eased) && { eased: simple(e.eased) }),
      ...(e.hiitSets != null && { hiitSets: maps(e.hiitSets).map(simple) }),
      sets: maps(e.sets).map(simple),
    }) as Workout['exercises'][number]),
  };
}

const CLEAN: { [K in List]?: (x: EditableTypes[K]) => EditableTypes[K] } = {
  exercises: (x) => flat(x),
  templates: (x) => ({ ...flat(x, 'exerciseIds'), targets: x.targets && Object.fromEntries(Object.entries(x.targets).filter(([, v]) => isMap(v)).map(([k, v]) => [k, simple(v)])) }),
  programs: (x) => ({ ...flat(x), schedule: texts(x.schedule) as Record<string, string> }),
  workouts: cleanWorkout,
  measurements: (x) => flat(x),
  supplements: (x) => ({ ...x, plan: { ...x.plan, days: x.plan.days && x.plan.days.filter((d) => upTo(6, d)) }, state: { ...x.state, pauses: maps(x.state.pauses).map(simple) as typeof x.state.pauses } }),
  // Eingelesen wird nur, was die App kennt.
  sports: (x) => ({ ...x, fields: fieldsOf(x.fields) }),
};

function cleanFlags(all: Record<string, ExerciseFlags>): Record<string, ExerciseFlags> {
  return Object.fromEntries(Object.entries(all).filter(([, v]) => isMap(v)).map(([id, { type, domain, muscles, ...rest }]) => [id, {
    ...simple(rest),
    ...(type && EX_TYPES.includes(type) && { type }),
    ...((domain === 'gym' || domain === 'mobility') && { domain }),
    ...(isMap(muscles) && { muscles: Object.fromEntries(Object.entries(muscles).filter(([, n]) => upTo(1, n))) }),
  }]));
}

const VALID: { [K in List]: (x: EditableTypes[K]) => boolean } = {
  exercises: (x) => !!x.name.trim(),
  templates: (x) => !!x.name.trim(),
  programs: (x) => !!x.name.trim(),
  workouts: (x) => isTime(x.date) && isTime(x.startTime) && (x.endTime == null || isTime(x.endTime)),
  measurements: (x) => isTime(x.date) && x.weight > 0 && upTo(1000, x.weight, x.bf ?? 0),
  supplements: (x) => !!x.name.trim() && upTo(MAX_STOCK, x.dose.stock ?? 0, x.dose.takenThen + 1) && isTime(x.createdAt || 1),
  supplement_log: (x) => DAY.test(x.date) && !!x.suppId,
  nutrition_logs: (x) => DAY.test(x.date) && !!x.entry.name && upTo(1e5, x.entry.calories, x.entry.protein, x.entry.carbs, x.entry.fat, x.entry.grams, x.entry.amount ?? 0),
  nutrition_goals: (x) => x.goals.calories > 0 && upTo(1e5, ...Object.values(x.goals)),
  food_library: (x) => !!x.name.trim() && upTo(1e5, ...Object.values(x.per)),
  meal_plans: (x) => hasPlanText(x) && Number.isInteger(x.order) && upTo(1e6, x.order),
  sports: (x) => !!x.name.trim() && Array.from(x.name).length <= MAX_NAME && x.icon.length <= 40,
};

function read<K extends List>(table: K, raw: unknown, toRow: (x: Row) => Row): EditableTypes[K][] {
  const seen = new Set<string>();
  return maps(raw).flatMap((x): EditableTypes[K][] => {
    try {
      const row = toRow(x);
      if (row.id == null || row.id === '' || seen.has(String(row.id))) return [];
      // Der Stempel aus der Datei zählt nicht: Eingelesen wird jetzt.
      const read = rowTo(table, { ...row, updated_at: 0 });
      const item = CLEAN[table]?.(read) ?? read;
      if (!VALID[table](item)) return [];
      seen.add(String(row.id));
      return [item];
    } catch {
      return [];
    }
  });
}

/** Feldnamen der Web-App (js/sync.js, toDb) */
const FROM_WEB: { [K in List]?: (x: Row) => Row } = {
  templates: (x) => ({ ...x, exercise_ids: x.exerciseIds }),
  // Sehr alte Dateien haben eine Liste von Montag bis Sonntag statt des Plans.
  programs: (x) => ({ ...x, in_order: x.inOrder, schedule: x.schedule ?? Object.fromEntries(maps(x.days).map((d, i) => [(i + 1) % 7, d.templateId])) }),
  workouts: (x) => ({ ...x, start_time: ms(x.startTime) || ms(x.date), end_time: ms(x.endTime) || null, date: ms(x.date) || ms(x.startTime), template_id: x.templateId, template_name: x.templateName }),
  measurements: (x) => ({ ...x, date: ms(x.date) }),
  supplements: (x) => ({
    ...x, time: x.timeOfDay ?? x.time, unit: x.dosageUnit ?? x.unit, supply: x.supplySize,
    weekdays: { days: x.frequencyDays, frequencyValue: x.frequencyValue, lastRefillTakenCount: x.lastRefillTakenCount, createdAt: ms(x.createdAt), color: x.color, notes: x.notes, scoopSize: x.scoopSize, pausePeriods: maps(x.pausePeriods) },
  }),
  supplement_log: (x) => ({ ...x, id: x.id ?? `${x.supId}_${x.date}`, supp_id: x.supId }),
  nutrition_logs: (x) => ({ ...x, time_of_day: x.timeOfDay ?? 'snack', logged_amount: x.loggedAmount, logged_unit: x.loggedUnit ?? 'g' }),
  food_library: (x) => ({ ...x, serving_size: x.servingSize, is_custom: x.isCustom }),
  meal_plans: (x) => ({ ...x, content: isPlain(x.content) ? x.content : '', sort_order: x.sortOrder }),
};
const WEB_NAME: Partial<Record<List, string>> = { supplement_log: 'supplementLog', nutrition_logs: 'nutritionLog', food_library: 'foodLibrary', meal_plans: 'mealPlans' };

const inRange = (v: unknown, min: number, max: number) => (typeof v === 'number' && v >= min && v <= max ? v : undefined);

function bodyOf(raw: unknown): Partial<BodyData> {
  if (!isMap(raw)) return {};
  const found = { height: inRange(raw.height, 100, 250), age: inRange(raw.age, ...AGE_RANGE), weight: inRange(raw.weight, 20, 400) };
  const known = <T extends string>(list: readonly T[], v: unknown) => list.find((x) => x === v);
  const chosen = { sex: known(['male', 'female', 'none'] as const, raw.sex), activity: known(ACTIVITIES, raw.activity), aim: known(AIMS, raw.aim), slow: typeof raw.slow === 'boolean' ? raw.slow : undefined };
  return Object.fromEntries(Object.entries({ ...found, ...chosen }).filter(([, v]) => v != null));
}

/** Aus einer alten Datei soll niemand heute krankgemeldet sein: Ein offener Zeitraum endet mit ihr. */
function closed(library: Library, exportedAt: number, now: number): Library {
  const absences = absencesOf(library).flatMap((a) => {
    if (typeof a.id !== 'string' || !DAY.test(a.from) || (a.to != null && !DAY.test(a.to))) return [];
    if (a.to || (exportedAt && now - exportedAt < 2 * 86_400_000)) return [a];
    const saved = exportedAt ? dayKey(exportedAt) : '';
    // Ein Deload hört auch von selbst auf.
    const to = lastDay(a) < saved ? lastDay(a) : saved;
    return to >= a.from ? [{ ...a, to }] : [];
  });
  return { ...library, profile: { ...library.profile, weekStatus: { absences } } };
}

const hash = (text: string) => ([...text].reduce((h, ch) => (Math.imul(h, 31) + ch.codePointAt(0)!) | 0, 7) >>> 0).toString(36);

/** null, wenn das keine Sicherung von DSCPLN ist */
export function readBackup(raw: unknown, now = Date.now()): Backup | null {
  if (!isMap(raw)) return null;
  const own = raw.app === APP && isMap(raw.library);
  const source = own ? raw.library : raw;
  if (!Array.isArray(source.exercises) || !Array.isArray(source.workouts)) return null;
  // Sehr alte Dateien haben den Plan als einzelnen Text.
  const oldText = !own && !maps(source.mealPlans).length && typeof source.mealPlanText === 'string' ? source.mealPlanText.trim() : '';
  // Die Kennung kommt aus dem Text: Dieselbe Datei zweimal ergibt einen Plan, eine andere noch einen.
  const oldPlan = oldText ? [{ id: `mp_${hash(oldText)}`, content: oldText, active: true }] : undefined;
  const list = <K extends List>(table: K, raw = source[own ? table : WEB_NAME[table] ?? table]) => read(table, raw, own ? (x) => ownRow(table, x) : FROM_WEB[table] ?? ((x) => x));
  const settings = own ? source.profile?.settings : source.settings;
  const profile = own
    ? toProfile({ ...source.profile, active_program_id: source.profile?.activeProgramId, exercise_flags: source.profile?.exerciseFlags, custom_categories: source.profile?.customCategories, week_status: source.profile?.weekStatus })
    : toProfile({ active_program_id: source.activeProgram?.id, exercise_flags: source.exerciseFlags, custom_categories: source.customCategories, week_status: source.weekStatus, settings });
  profile.exerciseFlags = cleanFlags(profile.exerciseFlags);
  profile.customCategories = texts(profile.customCategories) as typeof profile.customCategories;
  const goal = profile.settings.weeklyGoal;
  if (goal != null && !(Number.isInteger(goal) && upTo(14, goal))) delete profile.settings.weeklyGoal;
  const goals = own ? list('nutrition_goals') : read('nutrition_goals', [source.nutritionGoals], (x) => ({ ...x, id: GOALS_ID }));
  return {
    library: closed({
      ...emptyLibrary(),
      exercises: list('exercises'), templates: list('templates'), programs: list('programs'), workouts: list('workouts'), profile,
      measurements: list('measurements'), supplements: list('supplements'), supplement_log: list('supplement_log'),
      nutrition_logs: list('nutrition_logs'), nutrition_goals: goals, food_library: list('food_library'),
      meal_plans: list('meal_plans', oldPlan), sports: own ? list('sports') : [],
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
export const sizeOf = (library: Library) => LISTS.reduce((n, table) => n + ((table === 'meal_plans' ? library.meal_plans?.filter(hasPlanText) : library[table])?.length ?? 0), 0);

/* ---- Trainings als Tabelle ---- */

const HEAD = {
  de: ['Datum', 'Uhrzeit', 'Training', 'Übung', 'Typ', 'Satz', 'Satzart', 'kg', 'Wdh', 'RPE', 'km', 'Zeit', 'Minuten', 'Sekunden', 'Weitere Werte'],
  en: ['Date', 'Time', 'Workout', 'Exercise', 'Type', 'Set', 'Set type', 'kg', 'Reps', 'RPE', 'km', 'Duration', 'Minutes', 'Seconds', 'More values'],
};

/** Eine Zeile je Satz, älteste zuerst. Trennzeichen und BOM so, dass Excel in der jeweiligen Sprache die Datei gleich richtig öffnet. */
export function toCsv(library: Library, lang: Lang): string {
  const cell = (v: unknown) => {
    if (v == null) return '';
    if (typeof v === 'number') return lang === 'de' ? String(v).replace('.', ',') : String(v);
    // Ein Name, der mit = beginnt, wäre in Excel eine Formel.
    const s = String(v).replace(/^[=+\-@\t\r]/, "'$&");
    return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const two = (n: number) => String(n).padStart(2, '0');
  const rows = [...library.workouts].sort((a, b) => a.startTime - b.startTime).flatMap((w) => {
    const d = new Date(w.startTime);
    const day = lang === 'de' ? `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}` : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
    return w.exercises.flatMap((e) => e.sets.map((s, i) => [
      day, `${two(d.getHours())}:${two(d.getMinutes())}`, w.templateName, nameIn(entryName(library, e), lang), entryType(library, e), i + 1, s.type ?? 'N',
      s.weight, s.reps, s.rpe, s.km, s.time || null, s.minutes, s.secs, isSportEntry(e) ? unitTexts(e, lang).join(' · ') : null,
    ]));
  });
  return `\uFEFF${[HEAD[lang], ...rows].map((r) => r.map(cell).join(lang === 'de' ? ';' : ',')).join('\r\n')}`;
}
