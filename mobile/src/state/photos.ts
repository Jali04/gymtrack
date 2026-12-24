// Fortschrittsfotos: nur auf diesem Gerät, je Konto getrennt. Sie werden nie hochgeladen.
import { useSyncExternalStore } from 'react';

import { inOrder, type Photo, type PhotoData } from '../core/photos';
import { uid } from '../core/workout';
import { t } from '../lib/i18n';
import { hasDeviceLock, unlockDevice } from '../lib/device-lock';
import { deletePhoto, deletePhotos, discard, movePhoto, photoBase64, storeBase64, storePhoto, type Picked } from '../lib/photo-files';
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
  cache.set(scope, inOrder(photos));
  storage.savePhotos(scope, photos);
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

/** Fragt nach Face ID oder dem Code, wenn die Sperre an ist und das Handy eine hat. */
export async function unlockPhotos(): Promise<boolean> {
  if (!unlocked && (!lockOn() || !(await hasDeviceLock()) || (await unlockDevice(t('photoUnlock'), t('cancel'))))) {
    unlocked = true;
    changed();
  }
  return unlocked;
}

/** Auch das Ausschalten braucht Face ID oder den Code. */
export async function setPhotoLock(on: boolean): Promise<void> {
  if (on || !(await hasDeviceLock()) || (await unlockDevice(t('photoLockOff'), t('cancel')))) updatePrefs({ photoLock: on });
}

/* ---- Ändern ---- */

/** Gibt zurück, wie viele Bilder sich nicht speichern ließen. */
export async function addPhotos(picked: Picked[]): Promise<number> {
  const { scope } = getState();
  let failed = 0;
  for (const { uri, date } of picked) {
    const id = uid();
    try {
      await storePhoto(scope, id, uri);
      // Erst die Datei, dann der Eintrag: Bricht es dazwischen ab, zeigt nichts ins Leere.
      save(scope, [...photosOf(scope), { id, date }]);
    } catch {
      failed++;
    }
    discard(uri);
  }
  return failed;
}

export function setPhotoDate(id: string, date: number) {
  const { scope } = getState();
  save(scope, photosOf(scope).map((p) => (p.id === id ? { ...p, date } : p)));
}

export function removePhoto(id: string) {
  const { scope } = getState();
  save(scope, photosOf(scope).filter((p) => p.id !== id));
  deletePhoto(scope, id);
}

/** Nur nach dem Löschen des Kontos */
export function forgetPhotos(scope: string) {
  save(scope, []);
  try {
    deletePhotos(scope);
  } catch {
    // Ohne Einträge zeigt die App sie nicht mehr. Das Konto ist trotzdem gelöscht.
  }
}

/** Was ohne Konto entstanden ist und noch niemand übernommen hat */
export const guestPhotos = (): number => (getState().scope === GUEST ? 0 : photosOf(GUEST).length);

export async function adoptGuestPhotos(): Promise<void> {
  const { scope } = getState();
  if (scope === GUEST) return;
  for (const photo of photosOf(GUEST)) {
    await movePhoto(GUEST, scope, photo.id);
    save(scope, [...photosOf(scope).filter((p) => p.id !== photo.id), photo]);
    save(GUEST, photosOf(GUEST).filter((p) => p.id !== photo.id));
  }
}

/* ---- Sicherung ---- */

export async function photosForBackup(): Promise<PhotoData[]> {
  const { scope } = getState();
  const all: PhotoData[] = [];
  for (const photo of photosOf(scope)) all.push({ ...photo, base64: await photoBase64(scope, photo.id) });
  return all;
}

/** Fügt hinzu, was hier fehlt. */
export async function importPhotos(found: PhotoData[]): Promise<{ added: number; failed: number }> {
  const { scope } = getState();
  let [added, failed] = [0, 0];
  for (const { base64, ...photo } of found) {
    if (photosOf(scope).some((p) => p.id === photo.id)) continue;
    try {
      await storeBase64(scope, photo.id, base64);
      save(scope, [...photosOf(scope), photo]);
      added++;
    } catch {
      failed++;
    }
  }
  return { added, failed };
}
