// Änderungen an Vorlagen, Programmen, Übungen, gespeicherten Trainings, Messungen, Supplements, Ernährung und einzelnen Feldern des Profils: erst auf dem Gerät, dann im Konto.
//
// Jede Änderung merkt sich den Stand, von dem sie ausging. Beim Hochladen wird
// nur geschrieben, was sich hier geändert hat, und nur, wenn die Zeile im Konto
// inzwischen niemand anderes angefasst hat. Sonst werden beide Stände vereint.

import type { SupabaseClient } from '@supabase/supabase-js';

import {
  foodColumns, foodLogColumns, fromExercise, fromFood, fromFoodLog, fromMealPlan, fromMeasurement, fromNutritionGoals, fromProfileFields, fromProgram, fromSport, fromSupplement, fromSupplementLog, fromTemplate, fromWorkoutFields, PROFILE_ID, nutritionGoalsColumns, profileColumns, supplementColumns, toExercise, toFood, toFoodLog, toMealPlan, toMeasurement, toNutritionGoals, toProfileFields, toProgram, toSport, toSupplement, toSupplementLog, toTemplate, toWorkout,
  type ProfileFields, type Row,
} from './rows';
import { isStartGoals } from './start-foods';
import { SignedOut } from './sync';
import type { Exercise, Food, FoodLog, GoalValues, Library, MealPlan, Measurement, NutritionGoals, Program, Sport, Supplement, SupplementLog, Template, Workout } from './types';

export interface EditableTypes {
  templates: Template;
  programs: Program;
  exercises: Exercise;
  workouts: Workout;
  measurements: Measurement;
  supplements: Supplement;
  supplement_log: SupplementLog;
  nutrition_logs: FoodLog;
  nutrition_goals: NutritionGoals;
  food_library: Food;
  meal_plans: MealPlan;
  sports: Sport;
  /** Nur die Felder, die diese App ändern darf. Der Rest des Profils bleibt unberührt. */
  profiles: ProfileFields;
}
export type EditTable = keyof EditableTypes;
type Item = EditableTypes[EditTable];

export interface Edit {
  table: EditTable;
  id: string;
  /** Neuer Stand, null = gelöscht */
  item: Item | null;
  /** Letzter bekannter Stand im Konto, null = dort noch nicht vorhanden */
  base: Item | null;
  /** Zeitstempel dieser Änderung */
  at: number;
  /** Losgeschickte Stände mit ihrem Stempel. Ohne Antwort weiß man nicht, welcher davon im Konto liegt. */
  sent?: Item[];
  /** Zählt hoch, damit eine Änderung während des Hochladens nicht verloren geht. */
  rev: number;
  /** Aus einer Sicherung: nur anlegen. Gibt es die Zeile im Konto schon, bleibt sie, wie sie ist. */
  addOnly?: true;
}

interface Mapping {
  from: (item: Item) => Row;
  to: (r: Row) => Item;
  /** Vom verglichenen Stand zu den echten Spalten. `stored` ist die ganze Zeile aus dem Konto, null beim Anlegen. */
  columns?: (changes: Row, stored: Row | null) => Row;
}
const MAPPING: Record<EditTable, Mapping> = {
  templates: { from: fromTemplate as (item: Item) => Row, to: toTemplate as (r: Row) => Item },
  programs: { from: fromProgram as (item: Item) => Row, to: toProgram as (r: Row) => Item },
  exercises: { from: fromExercise as (item: Item) => Row, to: toExercise as (r: Row) => Item },
  workouts: { from: fromWorkoutFields as (item: Item) => Row, to: toWorkout as (r: Row) => Item },
  measurements: { from: fromMeasurement as (item: Item) => Row, to: toMeasurement as (r: Row) => Item },
  supplements: { from: fromSupplement as (item: Item) => Row, to: toSupplement as (r: Row) => Item, columns: supplementColumns },
  supplement_log: { from: fromSupplementLog as (item: Item) => Row, to: toSupplementLog as (r: Row) => Item },
  nutrition_logs: { from: fromFoodLog as (item: Item) => Row, to: toFoodLog as (r: Row) => Item, columns: foodLogColumns },
  nutrition_goals: { from: fromNutritionGoals as (item: Item) => Row, to: toNutritionGoals as (r: Row) => Item, columns: nutritionGoalsColumns },
  food_library: { from: fromFood as (item: Item) => Row, to: toFood as (r: Row) => Item, columns: foodColumns },
  meal_plans: { from: fromMealPlan as (item: Item) => Row, to: toMealPlan as (r: Row) => Item },
  sports: { from: fromSport as (item: Item) => Row, to: toSport as (r: Row) => Item },
  profiles: { from: fromProfileFields as (item: Item) => Row, to: toProfileFields as (r: Row) => Item, columns: profileColumns },
};

/** Zeile → App und zurück, damit auch Sicherungen aus einer Datei durch dieselbe Prüfung laufen. */
export const rowTo = <K extends EditTable>(table: K, r: Row) => MAPPING[table].to(r) as EditableTypes[K];
export function ownRow(table: EditTable, item: Row): Row {
  const { from, columns } = MAPPING[table];
  const row = from(item as Item);
  return { ...(columns ? columns(row, null) : row), id: item.id, updated_at: item.updated_at };
}

export const profileFields = ({ profile }: Library): ProfileFields => ({
  id: PROFILE_ID, activeProgramId: profile.activeProgramId, exerciseFlags: profile.exerciseFlags, weekStatus: profile.weekStatus,
  weeklyGoal: profile.settings.weeklyGoal, updated_at: profile.updated_at,
});

const itemsOf = (library: Library, table: EditTable): Item[] => (table === 'profiles' ? [profileFields(library)] : library[table] ?? []);

function withItems(library: Library, table: EditTable, items: Item[]): Library {
  if (table !== 'profiles') return { ...library, [table]: items };
  const { id: _id, weeklyGoal, ...fields } = items[0] as ProfileFields;
  // Änderungen aus älteren App-Versionen kennen das Wochenziel noch nicht.
  const settings = weeklyGoal === undefined ? library.profile.settings : { ...library.profile.settings, weeklyGoal };
  return { ...library, profile: { ...library.profile, ...fields, settings } };
}

/** Postgres gibt die Schlüssel in eigener Reihenfolge zurück. */
function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    const map = v as Row;
    return `{${Object.keys(map).filter((k) => map[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(map[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}
export const same = (a: unknown, b: unknown) => canon(a) === canon(b);

const isMap = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);

const sameExercises = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((e, i) => e.exId === b[i].exId && e.customName === b[i].customName);

/**
 * Gilt als Ganzes. Der Plan eines Programms: Der Reihe nach verschiebt jede Änderung auch die übrigen Tage.
 * Ein Zeitraum: Anfang von hier und Ende von dort ergäben keinen. Bei Supplements gehören Menge, Einheit
 * und Vorrat, der Rhythmus sowie Pause und Zeiträume zusammen. Kalorien und Nährstoffe gelten für eine
 * bestimmte Menge, Richtwerte ergeben zusammen den Tag.
 */
const WHOLE = ['schedule', 'exercise', 'absence', 'dose', 'plan', 'state', 'entry', 'per', 'goals'];

/**
 * Wer seit dem gemeinsamen Stand etwas geändert hat, gewinnt. Haben es beide, die
 * spätere Änderung. `sent`: Steht dort, was von hier kam, hat es niemand anderes geändert.
 */
function mergeValue(base: unknown, local: unknown, remote: unknown, localIsNewer: boolean, sent: unknown[] = [], name = ''): unknown {
  if (sent.some((x) => same(x, remote))) return local;
  const maps = !WHOLE.includes(name) && isMap(local) && isMap(remote);
  // Ein Training Übung für Übung, solange überall dieselben in derselben Reihenfolge stehen.
  const lists = name === 'exercises' && sameExercises(base, local) && sameExercises(base, remote);
  const spans = name === 'absences' && Array.isArray(local) && Array.isArray(remote);
  if (same(local, base) && !((maps || lists || spans) && sent.length)) return remote;
  if (same(remote, base) || same(local, remote)) return local;
  // Zwei verschiedene Wiedereinstiege nie mischen: Sonst wäre ein neuer Plan von Claude gleich beendet.
  if (name === 'comeback' && isMap(local) && isMap(remote) && local.startedAt !== remote.startedAt) {
    return Number(local.startedAt) > Number(remote.startedAt) ? local : remote;
  }
  if (lists) {
    const [from, mine, theirs] = [base, local, remote] as Row[][];
    const own = sent.filter((x) => sameExercises(base, x)) as Row[][];
    return mine.map((e, i) => mergeValue(from[i], e, theirs[i], localIsNewer, own.map((x) => x[i]), 'exercise'));
  }
  // Zwei Geräte können je einen Zeitraum eingetragen haben (wie _withMergedAbsences in js/sync.js).
  if (spans) {
    const byId = (v: unknown) => Object.fromEntries((Array.isArray(v) ? v : []).filter(isMap).map((a) => [a.id, a]));
    const merged = mergeValue(byId(base), byId(local), byId(remote), localIsNewer, sent.map(byId), 'absences-by-id') as Row;
    return Object.values(merged).sort((a, b) => (a.from + a.id < b.from + b.id ? -1 : 1));
  }
  // Zielwerte und Angaben zu Übungen einzeln vergleichen.
  if (maps) {
    const from = isMap(base) ? base : {};
    const keys = [...new Set([...Object.keys(remote), ...Object.keys(local)])];
    return Object.fromEntries(
      keys
        .map((k) => [k, mergeValue(from[k], local[k], remote[k], localIsNewer, sent.map((x) => (isMap(x) ? x[k] : undefined)), name === 'absences-by-id' ? 'absence' : k)])
        .filter(([, v]) => v !== undefined),
    );
  }
  return localIsNewer ? local : remote;
}

/** Vereint zwei Stände, die beide aus `base` entstanden sind. Bei Streit gilt der hiesige. */
export const mergeItem = <T extends Item>(base: T, local: T, remote: T): T => mergeValue(base, local, remote, true) as T;

/* ---- Auf dem Gerät ---- */

export const editFor = (edits: Edit[], table: EditTable, id: string) => edits.find((e) => e.table === table && e.id === id);

export function applyEdits(library: Library, edits: Edit[]): Library {
  const tables = new Set(edits.map((e) => e.table));
  return [...tables].reduce((lib, table) => {
    const items = itemsOf(lib, table);
    const own = new Map(edits.filter((e) => e.table === table).map((e) => [e.id, e.item]));
    const known = new Set(items.map((x) => x.id));
    return withItems(lib, table, [
      ...items.map((x) => (own.has(x.id) ? own.get(x.id)! : x)),
      ...[...own].filter(([id]) => !known.has(id)).map(([, item]) => item!),
    ].filter(Boolean));
  }, library);
}

const hasGoal = (table: EditTable, item: Item | null) => table !== 'profiles' || (item as ProfileFields).weeklyGoal !== undefined;
const withGoal = (item: Item, from: Item | null): Item => ({ ...item, weeklyGoal: (from as ProfileFields | null)?.weeklyGoal }) as ProfileFields;

/** Trägt eine Änderung ein. Mehrere an derselben Sache werden zu einer. */
export function addEdit(edits: Edit[], library: Library, table: EditTable, id: string, item: Item | null, now = Date.now()): Edit[] {
  const previous = editFor(edits, table, id);
  const inAccount = itemsOf(library, table).find((x) => x.id === id) ?? null;
  // Wartet noch eine Änderung aus einer App-Version ohne Wochenziel, fehlt es in ihrem Ausgangsstand. Das heißt nicht „hier geändert“.
  const older = previous?.base && !hasGoal(table, previous.item);
  const base = older ? withGoal(previous.base!, inAccount) : previous ? previous.base : inAccount;
  // Später als der Stand, den sie ersetzt oder zurückholt, auch wenn die Uhr dieses Geräts nachgeht.
  const at = Math.max(now, ...(previous?.sent ?? []).map((x) => (x.updated_at ?? 0) + 1), (previous?.at ?? 0) + 1, (base?.updated_at ?? 0) + 1, (item?.updated_at ?? 0) + 1);
  const edit: Edit = { table, id, item: item && { ...item, updated_at: at }, base, at, rev: (previous?.rev ?? 0) + 1, sent: previous?.sent };
  return [...edits.filter((e) => e !== previous), edit];
}

/** Nach dem Hochladen: `row` ist der Stand im Konto, null = dort nicht (mehr) vorhanden. */
export function settleEdit(edits: Edit[], sent: Edit, saved: Item | null): Edit[] {
  return edits.flatMap((e) => {
    if (e.table !== sent.table || e.id !== sent.id) return [e];
    // Während des Hochladens weiter geändert: Das Neue muss noch hinterher.
    if (e.rev === sent.rev) return [];
    const at = Math.max(e.at, (saved?.updated_at ?? 0) + 1);
    // Beim Hochladen kann etwas von anderen Geräten dazugekommen sein.
    // Nach einem abgelehnten Löschen auch.
    const known = sent.item ?? sent.base;
    const start = known && !hasGoal(e.table, known) ? withGoal(known, e.base) : known;
    const item = e.item && start && saved ? mergeItem(start, e.item, saved) : e.item;
    return [{ ...e, item: item && { ...item, updated_at: at }, base: saved, at, sent: undefined }];
  });
}

/** Trägt den Stand aus dem Konto in die Kontokopie ein. */
export function withSaved(library: Library, table: EditTable, id: string, saved: Item | null): Library {
  // Noch nie geladen: Eine einzelne Zeile sähe aus, als wäre das alles. Der nächste Abgleich bringt die ganze Liste.
  if (table !== 'profiles' && !library[table]) return library;
  const items = itemsOf(library, table);
  const next = items.some((x) => x.id === id)
    ? items.flatMap((x) => (x.id === id ? (saved ? [saved] : []) : [x]))
    : saved ? [...items, saved] : items;
  return withItems(library, table, next);
}

/* ---- Hochladen ---- */

const TRIES = 4;

/**
 * Schreibt eine Änderung ins Konto und gibt den Stand zurück, der jetzt dort liegt.
 * `onSend` hält vor jedem Schreiben fest, was losgeschickt wird.
 */
export async function sendEdit(
  client: SupabaseClient, userId: string, edit: Edit, stillHere: () => boolean, onSend: (sent: Item[]) => void = () => {},
): Promise<Item | null> {
  const { from, to, columns = (changes) => changes } = MAPPING[edit.table];
  // Vom Profil gibt es genau eine Zeile, ihre ID ist die des Kontos.
  const isProfile = edit.table === 'profiles';
  // Richtwerte ebenso, aber die Zeile kann noch fehlen.
  const isGoals = edit.table === 'nutrition_goals';
  const own: Record<string, string> = isGoals ? { user_id: userId } : { user_id: userId, id: edit.id };
  const key: Record<string, string> = isProfile ? { id: userId } : own;
  const read = async (): Promise<Row | null> => {
    const { data, error } = await client.from(edit.table).select('*').match(key).maybeSingle();
    if (error) throw error;
    if (data) return data;
    if (isProfile) throw new SignedOut();
    // Nach einer abgelaufenen Sitzung fehlt alles, ohne Fehler. Das heißt nicht „gelöscht“.
    const profile = await client.from('profiles').select('id').eq('id', userId).maybeSingle();
    if (profile.error) throw profile.error;
    if (!profile.data) throw new SignedOut();
    return null;
  };
  let sent = edit.sent ?? [];
  let { at } = edit;
  // Der hiesige Stand, nicht der vereinte: Was andere beigetragen haben, ist hier nie angekommen.
  const sending = (at: number) => {
    sent = [...sent.filter((x) => x.updated_at !== at), { ...edit.item!, updated_at: at }];
    onSend(sent);
  };

  for (let i = 0; i < TRIES; i++) {
    const row = await read();
    if (!stillHere()) throw new Error('account changed');

    if (!edit.item) {
      if (!row) return null;
      // Woanders später geändert: Dann bleibt es.
      const { base } = edit;
      const seen = !base ? false
        // Kontokopien aus älteren App-Versionen haben noch keinen Stempel.
        : base.updated_at == null ? same(from(base), from(to(row)))
        : Number(row.updated_at) <= base.updated_at;
      if (!seen && !sent.some((x) => x.updated_at === Number(row.updated_at))) return to(row);
      const { data, error } = await client.from(edit.table).delete()
        .match(key).eq('updated_at', row.updated_at).select('id');
      if (error) throw error;
      if (data.length) return null;
      continue;
    }

    const local = from(edit.item);
    if (!row) {
      // Woanders gelöscht, nachdem es hier geändert wurde: Das Löschen gilt. „Rückgängig“ hat keinen Stand im Konto (base).
      if (edit.base) {
        const { data: gone, error } = await client.from('deleted_records').select('deleted_at')
          .match({ user_id: userId, table_name: edit.table, record_id: edit.id }).maybeSingle();
        if (error) throw error;
        if (gone && Date.parse(gone.deleted_at) > edit.at) return null;
      }
      // Neu, oder woanders gelöscht und hier danach geändert. Eine ältere Kopie von
      // Gelöschtem überspringt die Datenbank; dann fehlt die Zeile beim Zurücklesen.
      const added = { ...columns(local, null), ...own, updated_at: at };
      sending(at);
      if (!stillHere()) throw new Error('account changed');
      const { error } = await client.from(edit.table)
        .upsert([added], { onConflict: isGoals ? 'user_id' : 'id,user_id', ignoreDuplicates: true });
      if (error) throw error;
      const saved = await read();
      if (!saved) {
        // Vorher gelöscht, aber die Uhr des anderen Geräts ging vor: Dann gilt das Anlegen.
        const mark = await client.from('deleted_records').select('version, deleted_at')
          .match({ user_id: userId, table_name: edit.table, record_id: edit.id }).maybeSingle();
        if (mark.error) throw mark.error;
        const version = Number(mark.data?.version);
        // Lag schon dort, nur die Antwort fehlte: Dann war das Löschen später.
        const wasThere = edit.sent?.some((x) => x.updated_at === version);
        if (!wasThere && version >= at && Date.parse(mark.data!.deleted_at) <= edit.at) {
          at = version + 1;
          continue;
        }
      }
      if (!saved) return null;
      if (Number(saved.updated_at) === at) return to(saved);
      continue;
    }

    if (edit.addOnly) return to(row);
    const remote = from(to(row));
    // Ohne älteren Stand ist die Zeile das eigene Anlegen, dessen Antwort fehlte. Richtwerte haben eine
    // feste Zeile je Konto, die kann auch die Web-App angelegt haben.
    const start = edit.base ?? (isGoals ? undefined : sent.findLast((x) => x.updated_at! <= Number(row.updated_at)) ?? sent[0]);
    const base: Row = start ? from(start) : {};
    const localIsNewer = edit.at > Number(row.updated_at) || (isGoals && isStartGoals((remote as { goals: GoalValues }).goals));
    // Hat jemand die Zeile nach dieser Änderung angefasst, zählt ein gleicher Wert nicht als eigener.
    // Das Profil ändert die Web-App mit jedem Satz, dort sagt der Stempel darüber nichts.
    const ownRows = isProfile || localIsNewer || sent.some((x) => x.updated_at === Number(row.updated_at)) ? sent.map(from) : [];
    const changes: Row = {};
    for (const key of Object.keys(local)) {
      const value = mergeValue(base[key], local[key], remote[key], localIsNewer, ownRows.map((x) => x[key]), key);
      if (!same(value, remote[key])) changes[key] = value ?? null;
    }
    if (edit.table === 'meal_plans' && edit.base && ![base.content, local.content, ...ownRows.map((x) => x.content)].includes(remote.content) && local.content !== base.content) {
      // Zwei Geräte haben den Text geändert. Der unterlegene bleibt als weiterer Plan, bei jedem Versuch unter derselben Kennung.
      const content = String(changes.content == null ? local.content : remote.content);
      if (content.trim()) {
        const other = { ...remote, ...own, id: `${edit.id}_${row.updated_at}`, content, active: false, updated_at: at };
        const { error } = await client.from(edit.table).upsert([other], { onConflict: 'id,user_id', ignoreDuplicates: true });
        if (error) throw error;
      }
    }
    if (!Object.keys(changes).length) return to(row);
    changes.updated_at = Math.max(edit.at, Number(row.updated_at) + 1);
    sending(changes.updated_at);
    const { data, error } = await client.from(edit.table)
      .update(columns(changes, row))
      .match(key).eq('updated_at', row.updated_at).select('*');
    if (error) throw error;
    if (data.length) return to(data[0]);
  }
  throw new Error('row keeps changing');
}

/** Was oft in mehreren Zeilen auf einmal entsteht */
const TOGETHER: EditTable[] = ['supplement_log', 'nutrition_logs'];
export const isFresh = (e: Edit) => TOGETHER.includes(e.table) && !!e.item && !e.base && !e.sent;

/**
 * Legt neue Zeilen einer Tabelle in einer Anfrage an und gibt die angelegten zurück. Was fehlt, gab es
 * schon oder hat eine Löschmarke: Das regelt sendEdit einzeln.
 */
export async function sendFresh(client: SupabaseClient, userId: string, edits: Edit[]): Promise<Item[]> {
  const { from, to, columns = (changes) => changes } = MAPPING[edits[0].table];
  const rows = edits.map((e) => ({ ...columns(from(e.item!), null), id: e.id, user_id: userId, updated_at: e.at }));
  const { data, error } = await client.from(edits[0].table)
    .upsert(rows, { onConflict: 'id,user_id', ignoreDuplicates: true }).select('*');
  if (error) throw error;
  return data.map(to);
}
