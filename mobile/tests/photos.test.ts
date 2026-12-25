import type { Library } from '../src/core/types';
import { emptyLibrary } from '../src/core/exercises';
import { inOrder, photosFromBackup, photoToBackup, takenAt, weightAt } from '../src/core/photos';

const mockDisk = new Map<string, string>();
const mockFiles = new Map<string, string>();
const mockStuck = { on: false };
const mockFull = { on: false };
const mockDiscarded: string[] = [];
const mockLock = { has: true, ok: true, asked: 0 };
jest.mock('../src/lib/kv', () => ({
  kv: { get: (k: string) => mockDisk.get(k) ?? null, set: (k: string, v: string) => {
    if (mockFull.on) throw new Error('disk full');
    mockDisk.set(k, v);
  }, remove: (k: string) => void mockDisk.delete(k) },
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
  photoBase64: async (scope: string, id: string) => {
    if (!mockFiles.has(`${scope}/${id}`)) throw new Error('no such file');
    return mockFiles.get(`${scope}/${id}`)!;
  },
  deletePhoto: (scope: string, id: string) => void mockFiles.delete(`${scope}/${id}`),
  deletePhotos: (scope: string) => {
    if (mockStuck.on) throw new Error('busy');
    [...mockFiles.keys()].filter((k) => k.startsWith(`${scope}/`)).forEach((k) => mockFiles.delete(k));
  },
  copyPhoto: async (from: string, to: string, id: string) => {
    if (!mockFiles.has(`${from}/${id}`) && mockFiles.has(`${to}/${id}`)) return;
    if (!mockFiles.has(`${from}/${id}`)) throw new Error('no such file');
    mockFiles.set(`${to}/${id}`, mockFiles.get(`${from}/${id}`)!);
  },
  clearPhotoCache: () => {},
  discard: (uri: string) => void mockDiscarded.push(uri),
}));

const { switchScope } = require('../src/state/store') as typeof import('../src/state/store');
const photos = require('../src/state/photos') as typeof import('../src/state/photos');

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 5, 15, 12);

beforeEach(() => {
  switchScope('guest');
  for (const scope of ['guest', 'u1', 'u2']) photos.forgetPhotos(scope);
  photos.lockPhotos();
  mockDiscarded.length = 0;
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
  const { photos: found, unread } = photosFromBackup({
    progressPics: [
      { id: 'p1', date: '2026-01-02T10:00:00.000Z', dataUrl }, { id: 'p2', date: NOW, dataUrl }, { id: 'p1', date: NOW, dataUrl },
      { id: '../../x', date: NOW, dataUrl }, { id: 'p3', date: NOW, dataUrl: 'data:text/html;base64,AAAA' }, { id: 'p4', date: NOW, dataUrl: 'https://example.com/a.jpg' },
      { id: 'p5', date: 'x', dataUrl }, null, 7,
    ],
  });
  expect(found.map((p) => p.id)).toEqual(['p1', 'p2']);
  // Was ein Bild sein will, aber nicht taugt, wird gemeldet. Das doppelte p1 zählt nicht.
  expect(unread).toBe(4);
  expect(photosFromBackup({ progressPics: found.map(photoToBackup) }).photos).toEqual(found);
  expect(photosFromBackup({ progressPics: {} }).photos).toEqual([]);
  expect(photosFromBackup(null).photos).toEqual([]);
});

test('neueste zuerst', () => {
  expect(inOrder([{ id: 'a', date: 1 }, { id: 'b', date: 2 }]).map((p) => p.id)).toEqual(['b', 'a']);
});

test('Hinzufügen, Datum ändern, löschen; was sich nicht speichern lässt, hat keinen Eintrag', async () => {
  expect(await photos.addPhotos([{ uri: 'a', date: NOW - DAY }, { uri: 'kaputt', date: NOW }, { uri: 'b', date: NOW }])).toEqual([{ uri: 'kaputt', date: NOW }]);
  expect(mockDiscarded).toEqual(['a', 'b']);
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
  const { photos: found } = photosFromBackup({ progressPics: [{ id: 'p1', date: NOW, dataUrl: 'data:image/png;base64,AAAA' }] });
  expect(await photos.importPhotos(found)).toEqual({ added: 1, failed: 0 });
  expect(await photos.importPhotos(found)).toEqual({ added: 0, failed: 0 });
  expect((await photos.photosForBackup()).photos[0]).toEqual({ id: 'p1', date: NOW, base64: 'AAAA' });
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

test('Übernahme nach einem Abbruch: nichts hängt, nichts geht verloren', async () => {
  await photos.addPhotos([{ uri: 'a', date: NOW }, { uri: 'b', date: NOW - DAY }, { uri: 'c', date: NOW - 2 * DAY }]);
  const [a, b] = photos.photosOf('guest');
  // a: Datei schon umgezogen, Eintrag noch nicht. b: Datei fehlt ganz.
  mockFiles.set(`u1/${a.id}`, 'a');
  mockFiles.delete(`guest/${a.id}`);
  mockFiles.delete(`guest/${b.id}`);
  switchScope('u1');
  const [failed] = await Promise.all([photos.adoptGuestPhotos(), photos.adoptGuestPhotos()]);
  expect(failed).toBe(1);
  expect(photos.photosOf('u1')).toHaveLength(2);
  expect([...mockFiles.values()].sort()).toEqual(['a', 'c']);
  expect(photos.photosOf('guest').map((p) => p.id)).toEqual([b.id]);
});

test('Voller Speicher: kein Eintrag, keine Datei, das Kamerafoto bleibt für einen neuen Versuch', async () => {
  mockFull.on = true;
  const failed = await photos.addPhotos([{ uri: 'a', date: NOW }]);
  mockFull.on = false;
  expect(failed).toHaveLength(1);
  expect([photos.photosOf('guest').length, mockFiles.size, mockDiscarded.length]).toEqual([0, 0, 0]);
  expect(await photos.addPhotos(failed)).toEqual([]);
});

test('Sicherung: fehlende und überzählige Fotos halten die anderen nicht auf, nicht Übernommenes ist dabei', async () => {
  await photos.addPhotos([{ uri: 'gast', date: NOW }]);
  switchScope('u1');
  await photos.addPhotos([{ uri: 'a', date: NOW }, { uri: 'b', date: NOW - DAY }]);
  mockFiles.delete(`u1/${photos.photosOf('u1')[0].id}`);
  expect(photos.photosHere()).toBe(3);
  const all = await photos.photosForBackup();
  expect([all.photos.map((p) => p.base64), all.missing]).toEqual([['b', 'gast'], 1]);
  expect((await photos.photosForBackup(1)).missing).toBe(2);
});

test('Sichern fragt nach Face ID, entsperrt aber nichts', async () => {
  expect(await photos.mayUsePhotos()).toBe(true);
  expect(await photos.mayUsePhotos()).toBe(true);
  expect(mockLock.asked).toBe(2);
});

test('Zwei offene Seiten fragen zusammen nur einmal', async () => {
  await Promise.all([photos.unlockPhotos(), photos.unlockPhotos()]);
  expect(mockLock.asked).toBe(1);
});

test('Konto weg, während Fotos eingelesen werden: nichts davon bleibt liegen', async () => {
  switchScope('u1');
  const found = ['p1', 'p2', 'p3'].map((id) => ({ id, date: NOW, base64: 'AAAA' }));
  const job = photos.importPhotos(found);
  switchScope('guest');
  photos.forgetPhotos('u1');
  await job;
  expect([mockFiles.size, photos.photosOf('u1').length]).toEqual([0, 0]);
});

test('Konto löschen klappt auch ohne freien Speicher; was nicht wegging, räumt der nächste Start weg', async () => {
  switchScope('u1');
  await photos.addPhotos([{ uri: 'a', date: NOW }]);
  mockStuck.on = true;
  photos.forgetPhotos('u1');
  mockStuck.on = false;
  expect(mockFiles.size).toBe(1);
  photos.tidyPhotos();
  expect(mockFiles.size).toBe(0);
  await photos.addPhotos([{ uri: 'b', date: NOW }]);
  mockFull.on = true;
  expect(() => photos.forgetPhotos('u1')).not.toThrow();
  mockFull.on = false;
  expect(mockFiles.size).toBe(0);
});

test('Erneut versuchen nach einem Kontowechsel legt nichts beim falschen Konto ab', async () => {
  switchScope('u2');
  expect(await photos.addPhotos([{ uri: 'a', date: NOW }], 'u1')).toEqual([]);
  expect([mockFiles.size, mockDiscarded]).toEqual([0, ['a']]);
});

test('Sperre: kommt die Antwort erst im Hintergrund, bleibt es zu', async () => {
  const { AppState } = require('react-native') as typeof import('react-native');
  const before = AppState.currentState;
  AppState.currentState = 'background';
  expect(await photos.unlockPhotos()).toBe(false);
  AppState.currentState = before;
  expect(await photos.unlockPhotos()).toBe(true);
});
