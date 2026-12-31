// Anmelden, Einwilligung und Abgleich.
import type { User } from '@supabase/supabase-js';
import { AppState as NativeAppState } from 'react-native';

import { authProblem } from '../core/auth-problem';
import { hasHealthConsent, healthConsentMetadata } from '../core/consent';
import type { ProfileFields } from '../core/rows';
import { editFor, isFresh, sendEdit, sendFresh, type Edit, type EditTable } from '../core/edits';
import { ConsentMissing, downloadLibrary, downloadRest, newestDeletedWorkout, ensureStartExercises, ensureStartFoods, isMissingTable, requireConsent, SignedOut, trainedInAccount, uploadWorkouts } from '../core/sync';
import type { TextKey } from '../lib/i18n';
import { mailTarget, supabase } from '../lib/supabase';
import { editSaved, editSending, editsSaved, forgetScope, getState, keepTrained, markUploaded, saveLibrary, setAccount, switchScope } from './store';
import { forgetPhotos } from './photos';
import { GUEST, storage } from './storage';

let running: Promise<void> | null = null;
let again = false;
/** Zählt die Male, in denen das ganze Konto geladen wurde. */
let loads = 0;

/** Lädt eigene Trainings hoch und holt die Daten aus dem Konto. Läuft nie doppelt. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runSync();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

let soon: ReturnType<typeof setTimeout> | undefined;
/** Für Haken, die kurz nacheinander gesetzt werden: ein Abgleich für alle. */
export function syncSoon() {
  clearTimeout(soon);
  soon = setTimeout(() => void syncNow(), 1500);
}

/**
 * Programme vor dem Profil: Die Web-App beendet ein aktives Programm, das sie nicht kennt.
 * Eine Vorlage darin darf dafür kurz fehlen.
 * Das Profil vor den Übungen: Dort steht der Typ einer Übung. Käme nach der Übung die
 * Verbindung abhanden, hielte die Web-App sie so lange für eine Kraftübung.
 * Gelöscht wird zuletzt und andersherum: eine Übung erst, wenn kein Training und keine Vorlage mehr darauf zeigt.
 */
const ORDER: EditTable[] = ['programs', 'profiles', 'exercises', 'templates', 'sports', 'workouts', 'measurements', 'supplements', 'supplement_log', 'nutrition_goals', 'food_library', 'nutrition_logs', 'meal_plans'];
/** Muss vor der ersten eigenen Zeile im Konto stehen. */
const START = { exercises: ensureStartExercises, food_library: ensureStartFoods } as Partial<Record<EditTable, typeof ensureStartExercises>>;
const rank = ({ table, item }: Edit) => (item ? ORDER.indexOf(table) : 2 * ORDER.length - ORDER.indexOf(table));
const inOrder = (edits: Edit[]) => [...edits].sort((a, b) => rank(a) - rank(b));

/**
 * Hat die Datenbank ein Programm abgelehnt, darf es dort auch nicht aktiv werden. Der Rest des
 * Profils geht trotzdem hinaus. Mit anderer `rev` bleibt das Programm in der Warteschlange.
 */
function withoutProgram(edit: Edit, missing: Set<string>): Edit {
  const item = edit.item as ProfileFields;
  if (edit.table !== 'profiles' || !missing.has(item.activeProgramId ?? '')) return edit;
  return { ...edit, rev: -1, item: { ...item, activeProgramId: (edit.base as ProfileFields | null)?.activeProgramId ?? null } as ProfileFields };
}

const isRejected = (error: unknown) => /^\w{5}$|^PGRST\d+$/.test((error as { code?: string }).code ?? '');
const FRESH_BLOCK = 50;

/** Legt Haken und Mahlzeiten gemeinsam an, einzeln bräuchte jede Zeile vier Anfragen. Gibt zurück, was damit erledigt ist. */
async function sendAllFresh(client: NonNullable<typeof supabase>, scope: string, stillHere: () => boolean, fresh: Edit[]) {
  const done = new Set<string>();
  const blocks = [...new Set(fresh.map((e) => e.table))].flatMap((table) => {
    const list = fresh.filter((e) => e.table === table);
    return Array.from({ length: Math.ceil(list.length / FRESH_BLOCK) }, (_, i) => list.slice(i * FRESH_BLOCK, (i + 1) * FRESH_BLOCK));
  });
  for (const block of blocks) {
    // Ohne Antwort weiß man nicht, ob sie angekommen sind.
    editSending(block, (e) => [e.item!]);
    let saved: Awaited<ReturnType<typeof sendFresh>> = [];
    try {
      saved = await sendFresh(client, scope, block);
    } catch (error) {
      if (!isRejected(error)) throw error;
    }
    if (!stillHere()) return done;
    saved.forEach((x) => done.add(x.id));
    editsSaved(block.flatMap((e) => saved.filter((x) => x.id === e.id).map((x) => [e, x] as const)));
    // Der Rest wurde nicht angelegt: Es gibt ihn dort schon, oder er wurde gelöscht. Das klärt sich einzeln.
    editSending(block.filter((e) => !done.has(e.id)), () => undefined);
  }
  return done;
}

async function runSync() {
  const { scope } = getState();
  if (!supabase || scope === GUEST) return;
  // Wer sich währenddessen ab- oder ummeldet, bekommt keine fremden Daten.
  const stillHere = () => getState().scope === scope;
  setAccount({ sync: 'syncing' });
  try {
    await requireConsent(supabase, scope);
    if (!stillHere()) return;

    // Was vor dem Hochladen schon wieder gelöscht wurde, verlässt das Gerät nicht.
    const { localWorkouts, edits } = getState();
    const saved = new Set(await uploadWorkouts(supabase, scope, localWorkouts.filter((w) => editFor(edits, 'workouts', w.id)?.item !== null)));
    if (!stillHere()) return;
    // Bestätigt gespeichert: ab jetzt zählt das Konto. So wird ein dort später
    // gelöschtes Training nicht noch einmal hochgeladen.
    markUploaded(saved);

    // Lehnt die Datenbank eine Änderung ab, bleibt sie liegen und hält die übrigen nicht auf.
    let rejected = false;
    const firstLoad = getState().lastSync == null;
    const started = new Set<EditTable>();
    const missing = new Set<string>();
    // Vor dem ersten Laden fehlt die Kontokopie, in die das Ergebnis gehört.
    const waiting = firstLoad ? [] : inOrder(getState().edits);
    let together: Set<string> | null = null;
    for (const edit of waiting) {
      try {
        if (isFresh(edit)) {
          together ??= await sendAllFresh(supabase, scope, stillHere, waiting.filter(isFresh));
          if (!stillHere()) return;
          if (together.has(edit.id)) continue;
        }
        if (!started.has(edit.table)) await START[edit.table]?.(supabase, scope);
        if (!stillHere()) return;
        started.add(edit.table);
        if (!edit.item && (edit.table === 'exercises' || edit.table === 'sports') && await trainedInAccount(supabase, scope, edit.table === 'sports' ? 'sportId' : 'exId', edit.id)) {
          if (!stillHere()) return;
          keepTrained(edit.table, edit.id);
          again = true;
          continue;
        }
        if (!stillHere()) return;
        const out = withoutProgram(edit, missing);
        const item = await sendEdit(supabase, scope, out, stillHere, (sent) => editSending([out], () => sent));
        if (!stillHere()) return;
        editSaved(out, item);
      } catch (error) {
        if (!stillHere()) return;
        if (!isRejected(error)) throw error;
        // Fehlt nur die Tabelle, wartet die Sportart hier, bis es sie gibt. Alles andere ist abgeglichen.
        if (edit.table === 'sports' && isMissingTable(error)) continue;
        rejected = true;
        if (edit.table === 'programs' && edit.item) missing.add(edit.id);
      }
    }

    const library = await downloadLibrary(supabase, scope);
    if (!stillHere()) return;
    saveLibrary(library, Date.now());
    loads++;
    // Änderungen von vor dem ersten Laden sind erst jetzt an der Reihe.
    if (firstLoad && getState().edits.length) again = true;
    // Übrig ist nur, was die Datenbank abgelehnt hat oder gerade erst dazukam.
    setAccount({ sync: (rejected || getState().localWorkouts.length) && !again ? 'failed' : 'idle' });
  } catch (error) {
    if (!stillHere()) return;
    if (error instanceof ConsentMissing) setAccount({ sync: 'consent' });
    else if (error instanceof SignedOut) setAccount({ sync: 'expired' });
    else setAccount({ sync: 'failed' });
  }
}

export type AuthResult = { ok: true } | { ok: false; message: TextKey };
export type SignInResult = { ok: true; needsConsent: boolean } | { ok: false; message: TextKey };
const failure = (error: unknown) => ({ ok: false as const, message: authProblem(error) });
/** Auch der sichere Speicher des Geräts kann scheitern. Dann soll keine Seite hängen bleiben. */
const guarded = <A extends unknown[], R>(job: (...args: A) => Promise<R>) => (...args: A): Promise<R | ReturnType<typeof failure>> => job(...args).catch(failure);

/** Läuft in diesem Bereich noch etwas? Beim Wechsel des Kontos bliebe es dort liegen. */
export const isBusy = (scope: string) => getState().scope === scope && !!(getState().current || getState().unit || storage.run(scope));

export const signIn = guarded(async (email: string, password: string): Promise<SignInResult> => {
  if (!supabase) return { ok: false, message: 'devLocal' };
  if (isBusy(GUEST)) return { ok: false, message: 'finishFirst' };

  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  return error ? failure(error) : enter(data.user);
});

/** `mail`: Das Konto gilt erst nach dem Link in der E-Mail. */
export const register = guarded(async (email: string, password: string): Promise<(SignInResult & { mail?: false }) | { ok: true; mail: true }> => {
  if (!supabase) return { ok: false, message: 'devLocal' };
  if (isBusy(GUEST)) return { ok: false, message: 'finishFirst' };
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(), password, options: { data: healthConsentMetadata(), emailRedirectTo: mailTarget },
  });
  if (error) return failure(error);
  return data.session && data.user ? enter(data.user) : { ok: true, mail: true };
});

/** Die Antwort ist dieselbe, ob es das Konto gibt oder nicht. */
export const sendPasswordMail = guarded(async (email: string): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: 'devLocal' };
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: mailTarget });
  return error ? failure(error) : { ok: true };
});

export const sendConfirmMail = guarded(async (email: string): Promise<AuthResult> => {
  if (!supabase) return { ok: false, message: 'devLocal' };
  const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: mailTarget } });
  return error ? failure(error) : { ok: true };
});

export const changePassword = guarded(async (current: string, next: string): Promise<AuthResult> => {
  const { email, scope } = getState();
  if (!supabase || !email) return { ok: false, message: 'sessionExpired' };
  // Ein offenes Handy allein soll nicht reichen, um jemanden auszusperren.
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: current });
  if (error) return error.code === 'invalid_credentials' ? { ok: false, message: 'currentPasswordWrong' } : failure(error);
  if (data.user.id !== scope || getState().scope !== scope) return { ok: false, message: 'sessionExpired' };
  const changed = await supabase.auth.updateUser({ password: next });
  return changed.error ? failure(changed.error) : { ok: true };
});

/** Löscht das Konto samt allen Daten, danach alles davon auf diesem Gerät. Das Passwort prüft der Server. */
export const deleteAccount = guarded(async (password: string): Promise<AuthResult> => {
  const { scope } = getState();
  if (!supabase || scope === GUEST) return { ok: false, message: 'sessionExpired' };
  // Nie ein anderes Konto als das angezeigte.
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== scope) return { ok: false, message: 'sessionExpired' };
  const { data, error } = await supabase.functions.invoke('delete-account', { body: { password } });
  if (error || !data?.deleted) {
    const code = await (error?.context as Response | undefined)?.json?.().then((x) => x?.error, () => undefined);
    if (code === 'wrong_password') return { ok: false, message: 'passwordWrong' };
    // Vielleicht ging nur die Antwort verloren. Dann gibt es das Konto schon nicht mehr.
    const { error: gone } = await supabase.auth.getUser();
    if (gone?.code !== 'user_not_found') return { ok: false, message: code === 'unauthorized' ? 'sessionExpired' : gone && authProblem(gone) === 'signInOffline' ? 'deleteUnknown' : 'deleteFailed' };
  }
  forgetScope(scope);
  forgetPhotos(scope);
  setAccount({ email: null, sync: 'idle' });
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  return { ok: true };
});

function enter(user: User): SignInResult {
  const before = getState().scope;
  switchScope(user.id);
  // Abgelaufene Sitzung, und jetzt meldet sich jemand anderes an.
  if (before !== user.id) dropAccountCopy(before);
  setAccount({ email: user.email ?? null, sync: 'idle' });
  const needsConsent = !hasHealthConsent(user);
  if (needsConsent) setAccount({ sync: 'consent' });
  else void syncNow();
  return { ok: true, needsConsent };
}

export async function giveConsent(): Promise<boolean> {
  if (!supabase) return false;
  // Steht im Konto inzwischen eine gleiche oder neuere Einwilligung, bleibt sie unverändert.
  const { data, error: offline } = await supabase.auth.getUser();
  if (offline) return false;
  if (!hasHealthConsent(data.user)) {
    const { error } = await supabase.auth.updateUser({ data: healthConsentMetadata() });
    if (error) return false;
  }
  void syncNow();
  return true;
}

/** Entfernt die Kopie der Kontodaten. Noch nicht hochgeladene Trainings bleiben. */
function dropAccountCopy(scope: string) {
  if (scope === GUEST) return;
  storage.saveLastSync(scope, null);
  storage.saveLibrary(scope, null);
  storage.saveBody(scope, null);
  storage.saveProducts(scope, null);
  storage.saveHints(scope, null);
  storage.saveClaude(scope, false);
}

/**
 * Meldet ab. Die Kopie der Kontodaten verschwindet vom Gerät; noch nicht
 * hochgeladene Trainings bleiben im Bereich dieses Kontos liegen.
 */
export async function signOut() {
  const { scope } = getState();
  switchScope(GUEST);
  setAccount({ email: null, sync: 'idle' });
  dropAccountCopy(scope);
  await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});
}

export interface ConnectedApp {
  id: string;
  name: string;
  since: string | null;
}

/** Zählt jedes Trennen. Eine Antwort von davor kennt es noch nicht. */
let disconnects = 0;

/** Apps, denen dieses Konto den Zugriff erlaubt hat. null = gerade nicht erreichbar */
export async function claudeAccess(): Promise<ConnectedApp[] | null> {
  const { scope } = getState();
  if (!supabase || scope === GUEST) return [];
  try {
    const before = disconnects;
    const { data, error } = await supabase.auth.oauth.listGrants();
    // Inzwischen abgemeldet oder ein anderes Konto: Die Antwort gehört nicht mehr hierher.
    if (error || getState().scope !== scope) return null;
    if (before !== disconnects) return await claudeAccess();
    storage.saveClaude(scope, !!data?.length);
    return (data ?? []).map((x) => ({ id: x.client.id, name: x.client.name || 'App', since: x.granted_at || null }));
  } catch {
    return null;
  }
}

/** Danach kann die App nichts mehr lesen, bis man sie neu verbindet. */
export async function disconnectApp(clientId: string): Promise<boolean> {
  if (!supabase) return false;
  const { scope } = getState();
  const ok = await supabase.auth.oauth.revokeGrant({ clientId }).then(({ error }) => !error, () => false);
  // Bleibt noch eine App verbunden, merkt sich das der nächste Abruf.
  if (ok) {
    disconnects++;
    storage.saveClaude(scope, false);
  }
  return ok;
}

/** undefined = ohne Konto, null = gerade nicht erreichbar */
export async function accountRest() {
  const { scope } = getState();
  if (!supabase || scope === GUEST) return undefined;
  return downloadRest(supabase, scope).catch(() => null);
}

/**
 * Vor dem Einlesen einer Sicherung: Nur wer den Stand im Konto kennt, weiß, was fehlt. Gibt den
 * Stempel für Eingelesenes zurück, null ohne Verbindung. Er ist neuer als alles Gelöschte, auch
 * wenn die Uhr eines anderen Geräts vorgeht.
 */
export async function freshLibrary(): Promise<number | null> {
  const { scope } = getState();
  if (!supabase || scope === GUEST) return Date.now();
  const before = loads;
  await syncNow();
  if (getState().scope !== scope || loads === before) return null;
  const deleted = await newestDeletedWorkout(supabase, scope).catch(() => null);
  return deleted == null || getState().scope !== scope ? null : Math.max(Date.now(), deleted + 1);
}

let started = false;

/** Einmal beim App-Start: Sitzung wiederherstellen und bei Rückkehr in die App abgleichen. */
export function startAccount() {
  if (started || !supabase) return;
  started = true;
  void supabase.auth.getSession().then(({ data }) => {
    if (data.session) setAccount({ email: data.session.user.email ?? null });
    void syncNow();
  });
  NativeAppState.addEventListener('change', (s) => {
    // Beim Wechsel zwischen Apps nicht jedes Mal den ganzen Verlauf laden.
    const { lastSync, localWorkouts, edits } = getState();
    const stale = !lastSync || Date.now() - lastSync > 5 * 60_000;
    if (s === 'active' && (stale || localWorkouts.length || edits.length)) void syncNow();
  });
}
