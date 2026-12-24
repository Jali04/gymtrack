// Fortschrittsfotos. Sie liegen nur auf dem Gerät, die Bilder selbst als Dateien.
import type { Library } from './types';

export interface Photo {
  id: string;
  /** Aufgenommen, in ms */
  date: number;
}

/** So weit darf eine Messung vom Foto entfernt sein, wie in der Web-App */
const WEIGHT_GAP = 14 * 86_400_000;

export const inOrder = (photos: Photo[]) => [...photos].sort((a, b) => b.date - a.date || (a.id < b.id ? 1 : -1));

export function weightAt(library: Library, date: number): number | null {
  const near = (library.measurements ?? [])
    .filter((m) => m.weight > 0 && Math.abs(m.date - date) <= WEIGHT_GAP)
    .sort((a, b) => Math.abs(a.date - date) - Math.abs(b.date - date));
  return near[0]?.weight ?? null;
}

const isTime = (n: number) => Number.isFinite(n) && n > 0 && n < 4_102_444_800_000;

/** Aufnahmezeit aus den Angaben im Bild: „2026:01:31 18:05:00“. In der Zukunft liegt sie nur bei falsch gestellter Kamera. */
export function takenAt(exif: Record<string, unknown> | null | undefined, now: number): number {
  const text = exif?.DateTimeOriginal ?? exif?.DateTime;
  const m = typeof text === 'string' ? /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(text) : null;
  if (!m) return now;
  const [year, month, day, hour, minute] = m.slice(1).map(Number);
  const time = new Date(year, month - 1, day, hour, minute).getTime();
  return isTime(time) && time <= now ? time : now;
}

export interface PhotoData extends Photo {
  base64: string;
}

const IMAGE = /^data:image\/[\w.+-]+;base64,([A-Za-z0-9+/]+={0,2})$/;
/** Die Kennung ist auch der Dateiname. */
const SAFE_ID = /^[\w-]{1,64}$/;

/** Fotos aus einer Sicherung, aus dieser App oder der Web-App. `unread` zählt, was ein Bild sein will, sich aber nicht lesen lässt. */
export function photosFromBackup(raw: unknown): { photos: PhotoData[]; unread: number } {
  const file = raw as { progressPics?: unknown; account?: { progress_pics?: unknown } } | null;
  const lists = [file?.progressPics, file?.account?.progress_pics].filter(Array.isArray).flat() as unknown[];
  const seen = new Map<string, PhotoData>();
  let unread = 0;
  for (const x of lists) {
    if (!x || typeof x !== 'object') continue;
    const { id, date, dataUrl, data_url } = x as Record<string, unknown>;
    const url = dataUrl ?? data_url;
    const found = typeof url === 'string' ? IMAGE.exec(url) : null;
    const time = typeof date === 'number' ? date : Number(date) || Date.parse(String(date));
    if (!url || seen.has(String(id))) continue;
    if (found && SAFE_ID.test(String(id)) && isTime(time)) seen.set(String(id), { id: String(id), date: Math.round(time), base64: found[1] });
    else unread++;
  }
  return { photos: [...seen.values()], unread };
}

/** In der Form, die auch die Web-App für ihre Fotos verwendet */
export const photoToBackup = ({ id, date, base64 }: PhotoData) =>
  ({ id, date: new Date(date).toISOString(), dataUrl: `data:image/jpeg;base64,${base64}` });
