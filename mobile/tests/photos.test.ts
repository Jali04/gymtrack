import type { Library } from '../src/core/types';
import { emptyLibrary } from '../src/core/exercises';
import { inOrder, photosFromBackup, photoToBackup, takenAt, weightAt } from '../src/core/photos';

const mockDisk = new Map<string, string>();
const mockFiles = new Map<string, string>();
const mockLock = { has: true, ok: true, asked: 0 };
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => void mockDisk.set(k, v), remove: (k: string) => void mockDisk.delete(k) },
}));
jest.mock('../src/lib/rest-notification', () => ({ scheduleRestEnd: jest.fn(), clearRestEnd: jest.fn() }));
jest.mock('../src/lib/rest-activity', () => ({ syncRestActivity: jest.fn() }));
jest.mock('../src/lib/supabase', () => ({ supabase: null }));
jest.mock('../src/lib/device-lock', () => ({
  hasDeviceLock: async () => mockLock.has,
  unlockDevice: async () => {
    mockLock.asked++;
    return mockLock.ok;
  },
}));
jest.mock('../src/lib/photo-files', () => ({
  photoUri: (scope: string, id: string) => `${scope}/${id}`,
  storePhoto: async (scope: string, id: string, uri: string) => {
    if (uri === 'kaputt') throw new Error('no image');
    mockFiles.set(`${scope}/${id}`, uri);
  },
  storeBase64: async (scope: string, id: string, base64: string) => void mockFiles.set(`${scope}/${id}`, base64),
  photoBase64: async (scope: string, id: string) => mockFiles.get(`${scope}/${id}`),
  deletePhoto: (scope: string, id: string) => void mockFiles.delete(`${scope}/${id}`),
  deletePhotos: (scope: string) => [...mockFiles.keys()].filter((k) => k.startsWith(`${scope}/`)).forEach((k) => mockFiles.delete(k)),
  movePhoto: async (from: string, to: string, id: string) => {
    mockFiles.set(`${to}/${id}`, mockFiles.get(`${from}/${id}`)!);
    mockFiles.delete(`${from}/${id}`);
  },
  discard: () => {},
}));

const { switchScope } = require('../src/state/store') as typeof import('../src/state/store');
const photos = require('../src/state/photos') as typeof import('../src/state/photos');

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15, 12);

beforeEach(() => {
  switchScope('guest');
  for (const scope of ['guest', 'u1', 'u2']) photos.forgetPhotos(scope);
  photos.lockPhotos();
  Object.assign(mockLock, { has: true, ok: true, asked: 0 });
});

test('Gewicht zum Foto: die nächste Messung, höchstens zwei Wochen entfernt', () => {
  const library = { ...emptyLibrary(), measurements: [{ id: 'a', date: NOW - 10 * DAY, weight: 80 }, { id: 'b', date: NOW - 3 * DAY, weight: 79 }] } as Library;
  expect(weightAt(library, NOW)).toBe(79);
  expect(weightAt(library, NOW - 30 * DAY)).toBeNull();
});

test('Aufnahmezeit aus dem Bild, sonst jetzt', () => {
  expect(new Date(takenAt({ DateTimeOriginal: '2025:01:31 18:05:00' }, NOW)).getFullYear()).toBe(2025);
  expect(takenAt({ DateTimeOriginal: '2031:01:31 18:05:00' }, NOW)).toBe(NOW);
  expect(takenAt({ DateTimeOriginal: '0000:00:00 00:00:00' }, NOW)).toBe(NOW);
  expect(takenAt(null, NOW)).toBe(NOW);
});

test('Sicherung: Fotos beider Apps, nichts anderes', () => {
  const dataUrl = 'data:image/jpeg;base64,AAAA';
  const found = photosFromBackup({
    progressPics: [
      { id: 'p1', date: '2026-01-02T10:00:00.000Z', dataUrl }, { id: 'p2', date: NOW, dataUrl }, { id: 'p1', date: NOW, dataUrl },
      { id: '../../x', date: NOW, dataUrl }, { id: 'p3', date: NOW, dataUrl: 'data:text/html;base64,AAAA' }, { id: 'p4', date: NOW, dataUrl: 'https://example.com/a.jpg' },
      { id: 'p5', date: 'x', dataUrl }, null, 7,
    ],
  });
  expect(found.map((p) => p.id)).toEqual(['p1', 'p2']);
  expect(photosFromBackup({ progressPics: found.map(photoToBackup) })).toEqual(found);
  expect(photosFromBackup({ progressPics: {} })).toEqual([]);
  expect(photosFromBackup(null)).toEqual([]);
});

test('neueste zuerst', () => {
  expect(inOrder([{ id: 'a', date: 1 }, { id: 'b', date: 2 }]).map((p) => p.id)).toEqual(['b', 'a']);
});

test('Hinzufügen, Datum ändern, löschen; was sich nicht speichern lässt, hat keinen Eintrag', async () => {
  expect(await photos.addPhotos([{ uri: 'a', date: NOW - DAY }, { uri: 'kaputt', date: NOW }, { uri: 'b', date: NOW }])).toBe(1);
  const [b, a] = photos.photosOf('guest');
  expect([mockFiles.get(`guest/${a.id}`), mockFiles.get(`guest/${b.id}`)]).toEqual(['a', 'b']);
  photos.setPhotoDate(a.id, NOW + 1);
  expect(photos.photosOf('guest')[0].id).toBe(a.id);
  photos.removePhoto(a.id);
  expect(photos.photosOf('guest').map((p) => p.id)).toEqual([b.id]);
  expect(mockFiles.size).toBe(1);
});

test('Fotos sind je Konto getrennt, ohne Konto Entstandenes kommt auf Wunsch dazu', async () => {
  await photos.addPhotos([{ uri: 'a', date: NOW }]);
  switchScope('u1');
  expect(photos.photosOf('u1')).toEqual([]);
  expect(photos.guestPhotos()).toBe(1);
  await photos.adoptGuestPhotos();
  expect(photos.photosOf('u1')).toHaveLength(1);
  expect(photos.guestPhotos()).toBe(0);
  switchScope('u2');
  expect(photos.photosOf('u2')).toEqual([]);
  photos.forgetPhotos('u1');
  expect(mockFiles.size).toBe(0);
});

test('Einlesen fügt nur Fehlendes hinzu', async () => {
  const found = photosFromBackup({ progressPics: [{ id: 'p1', date: NOW, dataUrl: 'data:image/png;base64,AAAA' }] });
  expect(await photos.importPhotos(found)).toEqual({ added: 1, failed: 0 });
  expect(await photos.importPhotos(found)).toEqual({ added: 0, failed: 0 });
  expect((await photos.photosForBackup())[0]).toEqual({ id: 'p1', date: NOW, base64: 'AAAA' });
});

test('Sperre: ohne Face ID oder Code bleibt es zu, auch das Ausschalten', async () => {
  mockLock.ok = false;
  expect(await photos.unlockPhotos()).toBe(false);
  await photos.setPhotoLock(false);
  expect(photos.lockOn()).toBe(true);
  mockLock.ok = true;
  expect(await photos.unlockPhotos()).toBe(true);
  photos.lockPhotos();
  await photos.setPhotoLock(false);
  mockLock.asked = 0;
  expect(await photos.unlockPhotos()).toBe(true);
  expect(mockLock.asked).toBe(0);
  await photos.setPhotoLock(true);
  photos.lockPhotos();
  mockLock.has = false;
  expect(await photos.unlockPhotos()).toBe(true);
});
