// Abgleich mit dem Konto.
//
// Diese App ändert keine bestehenden Daten: Sie liest, und sie legt Trainings
// neu an, die auf diesem Gerät entstanden sind (insert, vorhandene Zeilen
// bleiben unberührt). Kein Update, kein Löschen, kein Schreiben ins Profil.

import type { SupabaseClient } from '@supabase/supabase-js';

import { hasHealthConsent } from './consent';
import { DEFAULT_EXERCISES } from './exercises';
import { fromWorkout, toExercise, toProfile, toProgram, toTemplate, toWorkout } from './rows';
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

async function readAll(client: SupabaseClient, table: string, userId: string): Promise<Record<string, any>[]> {
  const rows: Record<string, any>[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

export async function downloadLibrary(client: SupabaseClient, userId: string): Promise<Library> {
  const [exercises, templates, programs, workouts, profile] = await Promise.all([
    readAll(client, 'exercises', userId),
    readAll(client, 'templates', userId),
    readAll(client, 'programs', userId),
    readAll(client, 'workouts', userId),
    client
      .from('profiles')
      .select('active_program_id, exercise_flags, custom_categories, week_status, settings')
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
    exercises: exercises.length ? exercises.map(toExercise) : DEFAULT_EXERCISES,
    templates: templates.map(toTemplate),
    programs: programs.map(toProgram),
    profile: toProfile(profile.data),
    workouts: workouts.map(toWorkout),
  };
}
