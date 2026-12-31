// Abgleich mit dem Konto.
//
// Trainings legt die App nur neu an (insert, vorhandene Zeilen bleiben
// unberührt). Alles Übrige, auch einzelne Felder des Profils, lässt sich
// ändern, siehe edits.ts.

import type { SupabaseClient } from '@supabase/supabase-js';

import { hasHealthConsent } from './consent';
import { START_EXERCISES } from './exercises';
import { foodColumns, fromExercise, fromFood, fromWorkout, toExercise, toFood, toFoodLog, toMealPlan, toMeasurement, toNutritionGoals, toProfile, toProgram, toSport, toSupplement, toSupplementLog, toTemplate, toWorkout } from './rows';
import { START_FOODS } from './start-foods';
import type { Library, Workout } from './types';

const PAGE = 1000; // Supabase liefert höchstens 1000 Zeilen pro Anfrage
const UPLOAD_BLOCK = 50;

export class ConsentMissing extends Error {}
export class SignedOut extends Error {}

/** Prüft beim Server (nicht nur in der gespeicherten Sitzung), wer angemeldet ist und eingewilligt hat. */
export async function requireConsent(client: SupabaseClient, userId: string): Promise<void> {
  const { data, error } = await client.auth.getUser();
  if (error) {
    if (error.status === 401 || error.status === 403 || error.name === 'AuthSessionMissingError') throw new SignedOut();
    throw error;
  }
  if (data.user.id !== userId) throw new SignedOut();
  if (!hasHealthConsent(data.user)) throw new ConsentMissing();
}

/** Lädt Trainings hoch und gibt die IDs zurück, die sicher im Konto liegen. */
export async function uploadWorkouts(client: SupabaseClient, userId: string, workouts: Workout[]): Promise<string[]> {
  const saved: string[] = [];
  const insert = async (block: Workout[]) => {
    const { error } = await client
      .from('workouts')
      .upsert(block.map((w) => fromWorkout(w, userId)), { onConflict: 'id,user_id', ignoreDuplicates: true });
    if (!error) saved.push(...block.map((w) => w.id));
    return error;
  };
  for (let i = 0; i < workouts.length; i += UPLOAD_BLOCK) {
    const block = workouts.slice(i, i + UPLOAD_BLOCK);
    const error = await insert(block);
    // Lehnt die Datenbank etwas ab (Postgres-Fehlercode), darf ein einzelnes
    // Training die übrigen nicht aufhalten. Bei Netzfehlern hilft das nicht.
    if (error && !/^\w{5}$/.test(error.code ?? '')) throw error;
    if (error && block.length > 1) for (const w of block) await insert([w]);
  }
  return saved;
}

/**
 * Ein neues Konto hat noch keine Übungen, die App zeigt dann die Startliste. Sie
 * muss vor der ersten eigenen Übung im Konto stehen, sonst wäre sie danach weg.
 */
export const ensureStartExercises = (client: SupabaseClient, userId: string) =>
  ensureStart(client, userId, 'exercises', START_EXERCISES.map((x) => ({ ...fromExercise(x), id: x.id })));
/** Für Lebensmittel gilt dasselbe. */
export const ensureStartFoods = (client: SupabaseClient, userId: string) =>
  ensureStart(client, userId, 'food_library', START_FOODS.map((x) => ({ ...foodColumns(fromFood(x)), id: x.id })));

async function ensureStart(client: SupabaseClient, userId: string, table: string, items: Record<string, unknown>[]): Promise<void> {
  const { data, error } = await client.from(table).select('id').eq('user_id', userId).order('id').range(0, 0);
  if (error) throw error;
  if (data.length) return;
  // Kleinster Stempel wie in der Web-App: Jede echte Änderung ist neuer, und dort Gelöschtes bleibt gelöscht.
  const rows = items.map((x) => ({ ...x, user_id: userId, updated_at: 1 }));
  const added = await client.from(table).upsert(rows, { onConflict: 'id,user_id', ignoreDuplicates: true });
  if (added.error) throw added.error;
}

/** Trainiert ist eine Übung oder Sportart auch dann, wenn dieses Gerät das Training noch nicht kennt. */
export async function trainedInAccount(client: SupabaseClient, userId: string, key: 'exId' | 'sportId', id: string): Promise<boolean> {
  const [workouts, profile] = await Promise.all([
    client.from('workouts').select('id').eq('user_id', userId).contains('exercises', JSON.stringify([{ [key]: id }])).range(0, 0),
    client.from('profiles').select('current_workout').eq('id', userId).maybeSingle(),
  ]);
  if (workouts.error) throw workouts.error;
  if (profile.error) throw profile.error;
  if (!profile.data) throw new SignedOut();
  const running = profile.data.current_workout?.exercises;
  return workouts.data.length > 0 || (Array.isArray(running) && running.some((e) => e?.[key] === id));
}

async function readAll(client: SupabaseClient, table: string, userId: string, order = 'id'): Promise<Record<string, any>[]> {
  const rows: Record<string, any>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order(order)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/** Ein Training mit einem kleineren Stempel als seine Löschmarke überspringt die Datenbank ohne Fehler. */
export async function newestDeletedWorkout(client: SupabaseClient, userId: string): Promise<number> {
  const marks = await readAll(client, 'deleted_records', userId);
  return marks.filter((x) => x.table_name === 'workouts').reduce((max, x) => Math.max(max, Number(x.version) || 0), 0);
}

/** Für den vollständigen Export: was im Konto liegt, ohne dass diese App es braucht. */
export async function downloadRest(client: SupabaseClient, userId: string) {
  await requireConsent(client, userId);
  const [user, profile, ...lists] = await Promise.all([
    client.auth.getUser(),
    client.from('profiles').select('*').eq('id', userId).maybeSingle(),
    ...REST.map((table) => readAll(client, table, userId)),
  ]);
  if (user.error ?? profile.error) throw user.error ?? profile.error;
  // Ohne Profilzeile ist die Sitzung abgelaufen, dann sind auch die Listen leer.
  if (!profile.data) throw new SignedOut();
  return { email: user.data.user?.email, created_at: user.data.user?.created_at, consent: user.data.user?.user_metadata, profile: profile.data, ...Object.fromEntries(REST.map((table, i) => [table, lists[i]])) };
}
// Supplements noch einmal roh: Darin steht manches, was nur die Web-App kennt.
const REST = ['progress_pics', 'achievements', 'ai_chats', 'supplements', 'deleted_records'];

/** Die Migration dazu ist in diesem Projekt noch nicht gelaufen. */
export const isMissingTable = (error: unknown) => ['PGRST205', '42P01'].includes((error as { code?: string } | null)?.code ?? '');

/** Kennt das Konto die Tabelle noch nicht, fehlen nur die Sportarten. Der übrige Abgleich geht weiter. */
const readSports = (client: SupabaseClient, userId: string) =>
  readAll(client, 'sports', userId).catch((error) => {
    if (isMissingTable(error)) return null;
    throw error;
  });

export async function downloadLibrary(client: SupabaseClient, userId: string): Promise<Library> {
  const [exercises, templates, programs, workouts, measurements, supplements, supplementLog, foodLogs, goals, foods, mealPlans, sports, profile] = await Promise.all([
    readAll(client, 'exercises', userId),
    readAll(client, 'templates', userId),
    readAll(client, 'programs', userId),
    readAll(client, 'workouts', userId),
    readAll(client, 'measurements', userId),
    readAll(client, 'supplements', userId),
    // Immer alle: Der Vorrat zählt jede Einnahme.
    readAll(client, 'supplement_log', userId),
    readAll(client, 'nutrition_logs', userId),
    readAll(client, 'nutrition_goals', userId, 'user_id'),
    readAll(client, 'food_library', userId),
    readAll(client, 'meal_plans', userId),
    readSports(client, userId),
    client
      .from('profiles')
      .select('active_program_id, exercise_flags, custom_categories, week_status, settings, updated_at')
      .eq('id', userId)
      .maybeSingle(),
  ]);
  if (profile.error) throw profile.error;
  // Jedes Konto hat eine Profilzeile. Fehlt sie, ist die Sitzung unterwegs
  // abgelaufen: Dann liefert die Datenbank überall leere Listen ohne Fehler, und
  // die würden den Verlauf auf dem Gerät durch nichts ersetzen.
  if (!profile.data) throw new SignedOut();
  return {
    // Neues Konto ohne Übungen: gleiche Startliste wie in der Web-App.
    exercises: exercises.length ? exercises.map(toExercise) : START_EXERCISES,
    templates: templates.map(toTemplate),
    programs: programs.map(toProgram),
    profile: toProfile(profile.data),
    workouts: workouts.map(toWorkout),
    measurements: measurements.map(toMeasurement),
    supplements: supplements.map(toSupplement),
    supplement_log: supplementLog.map(toSupplementLog),
    nutrition_logs: foodLogs.map(toFoodLog),
    nutrition_goals: goals.map(toNutritionGoals),
    food_library: foods.length ? foods.map(toFood) : START_FOODS,
    meal_plans: mealPlans.map(toMealPlan),
    ...(sports && { sports: sports.map(toSport) }),
  };
}
