// Fortschrittsfotos: nur auf diesem Gerät, je Konto getrennt. Sie werden nie hochgeladen.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { inOrder, type Photo, type PhotoData } from '../core/photos';
import { uid } from '../core/workout';
import { t } from '../lib/i18n';
import { hasDeviceLock, unlockDevice } from '../lib/device-lock';
import { clearPhotoCache, copyPhoto, deletePhoto, deletePhotos, discard, photoBase64, storeBase64, storePhoto, type Picked } from '../lib/photo-files';
import { getState, updatePrefs } from './store';
import { GUEST, storage } from './storage';

let unlocked = false;
const cache = new Map<string, Photo[]>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export function photosOf(scope: string): Photo[] {
  if (!cache.has(scope)) cache.set(scope, inOrder(storage.photos(scope)));
  return cache.get(scope)!;
}

function save(scope: string, photos: Photo[]) {
  // Erst speichern: Schlägt das fehl, soll die Liste auch nichts anderes zeigen.
  storage.savePhotos(scope, photos);
  cache.set(scope, inOrder(photos));
  changed();
}

export const usePhotos = (scope: string) => useSyncExternalStore(subscribe, () => photosOf(scope));
export const useUnlocked = () => useSyncExternalStore(subscribe, () => unlocked);

/* ---- Sperre ---- */

export const lockOn = () => getState().prefs.photoLock !== false;

export function lockPhotos() {
  if (!unlocked) return;
  unlocked = false;
  changed();
}

// Egal, welche Seite offen ist: Im Hintergrund wird immer gesperrt.
AppState.addEventListener('change', (now) => {
  if (now === 'background') lockPhotos();
});

/** Einmal nach Face ID oder dem Code fragen, wenn die Sperre an ist und das Handy eine hat. Entsperrt nichts. */
export const mayUsePhotos = async (): Promise<boolean> =>
  unlocked || !lockOn() || !(await hasDeviceLock()) || unlockDevice(t('photoUnlock'), t('cancel'));

let asking: Promise<boolean> | null = null;

/** Zeigt die Fotos, bis jemand sie verlässt oder die App in den Hintergrund geht. Fragt nie doppelt. */
export function unlockPhotos(): Promise<boolean> {
  asking ??= mayUsePhotos().then((allowed) => {
    // Kommt die Antwort erst, wenn die App schon weg ist, bleibt es gesperrt.
    const ok = allowed && AppState.currentState !== 'background';
    unlocked = ok;
    changed();
    return ok;
  }).finally(() => {
    asking = null;
  });
  return asking;
}

/** Auch das Ausschalten braucht Face ID oder den Code. */
export async function setPhotoLock(on: boolean): Promise<void> {
  if (on || !(await hasDeviceLock()) || (await unlockDevice(t('photoLockOff'), t('cancel')))) updatePrefs({ photoLock: on });
}

/* ---- Ändern ---- */

/** Legt ein Bild ab: erst die Datei, dann der Eintrag. Wurde das Konto inzwischen gewechselt oder gelöscht, bleibt nichts liegen. */
async function keep(scope: string, photo: Photo, store: () => Promise<void>) {
  await store();
  try {
    if (getState().scope !== scope) throw new Error('scope changed');
    save(scope, [...photosOf(scope), photo]);
  } catch (error) {
    deletePhoto(scope, photo.id);
    throw error;
  }
}

/** Gibt zurück, was sich nicht speichern ließ. Ein Kamerafoto gibt es sonst nirgends, seine Kopie bleibt deshalb liegen. */
export async function addPhotos(picked: Picked[], scope = getState().scope): Promise<Picked[]> {
  const failed: Picked[] = [];
  for (const one of picked) {
    // Inzwischen abgemeldet: Die Bilder gehören zu keinem anderen Konto.
    if (getState().scope !== scope) {
      discard(one.uri);
      continue;
    }
    const id = uid();
    try {
      await keep(scope, { id, date: one.date }, () => storePhoto(scope, id, one.uri));
      discard(one.uri);
    } catch {
      failed.push(one);
    }
  }
  return failed;
}

export function setPhotoDate(id: string, date: number) {
  const { scope } = getState();
  save(scope, photosOf(scope).map((p) => (p.id === id ? { ...p, date } : p)));
}

/** Erst die Datei: Was als gelöscht gilt, soll auch wirklich weg sein. Wirft, wenn das nicht klappt. */
export function removePhoto(id: string) {
  const { scope } = getState();
  deletePhoto(scope, id);
  save(scope, photosOf(scope).filter((p) => p.id !== id));
}

/** Nur nach dem Löschen des Kontos. Klappt es nicht gleich, versucht es jeder App-Start wieder. */
export function forgetPhotos(scope: string) {
  cache.delete(scope);
  try {
    deletePhotos(scope);
    storage.savePhotos(scope, []);
  } catch {
    try {
      storage.savePhotoTrash([...new Set([...storage.photoTrash(), scope])]);
    } catch {
      // Kein Speicher frei. Das Abmelden darf daran nicht scheitern.
    }
  }
  changed();
}

function emptyPhotoTrash() {
  const trash = storage.photoTrash();
  if (!trash.length) return;
  storage.savePhotoTrash(trash.filter((scope) => {
    try {
      deletePhotos(scope);
      return false;
    } catch {
      return true;
    }
  }));
}

/** Beim App-Start */
export function tidyPhotos() {
  try {
    emptyPhotoTrash();
  } catch {
    // Der nächste Start versucht es wieder.
  }
  clearPhotoCache();
}

/** Was ohne Konto entstanden ist und noch niemand übernommen hat */
export const guestPhotos = (): number => (getState().scope === GUEST ? 0 : photosOf(GUEST).length);

let adopting = false;

/** Kopie, Eintrag, dann erst das Original weg: Ein Abbruch an jeder Stelle lässt sich wiederholen. Gibt zurück, was nicht ging. */
export async function adoptGuestPhotos(): Promise<number> {
  const { scope } = getState();
  if (scope === GUEST || adopting) return 0;
  adopting = true;
  let failed = 0;
  try {
    for (const photo of photosOf(GUEST)) {
      if (getState().scope !== scope) break;
      try {
        await copyPhoto(GUEST, scope, photo.id);
        if (getState().scope !== scope) {
          deletePhoto(scope, photo.id);
          break;
        }
        save(scope, [...photosOf(scope).filter((p) => p.id !== photo.id), photo]);
        deletePhoto(GUEST, photo.id);
        save(GUEST, photosOf(GUEST).filter((p) => p.id !== photo.id));
      } catch {
        failed++;
      }
    }
  } finally {
    adopting = false;
  }
  return failed;
}

/* ---- Sicherung ---- */

/** Mehr liest das Einlesen nicht (`MAX_BYTES` in app/data.tsx), mit Platz für alles andere. */
const MAX_BACKUP = 150e6;

/** Auch ohne Konto Entstandenes, das noch niemand übernommen hat */
export const photosHere = (): number => photosOf(getState().scope).length + guestPhotos();

/** `missing`: nicht lesbar oder zu viel für eine Datei. Die neuesten gehen vor. */
export async function photosForBackup(limit = MAX_BACKUP): Promise<{ photos: PhotoData[]; missing: number }> {
  const { scope } = getState();
  const photos: PhotoData[] = [];
  let [missing, size] = [0, 0];
  for (const from of new Set([scope, GUEST])) {
    for (const photo of photosOf(from)) {
      const base64 = await photoBase64(from, photo.id).catch(() => '');
      if (!base64 || size + base64.length > limit) {
        missing++;
        continue;
      }
      size += base64.length;
      photos.push({ ...photo, base64 });
    }
  }
  return { photos, missing };
}

/** Fügt hinzu, was hier fehlt. */
export async function importPhotos(found: PhotoData[]): Promise<{ added: number; failed: number }> {
  const { scope } = getState();
  let [added, failed] = [0, 0];
  for (const { base64, ...photo } of found) {
    if (getState().scope !== scope) break;
    if (photosOf(scope).some((p) => p.id === photo.id)) continue;
    try {
      await keep(scope, photo, () => storeBase64(scope, photo.id, base64));
      added++;
    } catch {
      failed++;
    }
  }
  return { added, failed };
}
