import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { takenAt } from '../core/photos';

/** Reicht für den ganzen Bildschirm und hält hundert Fotos unter etwa 50 MB. */
const LONG_SIDE = 1600;

/** Der Ordner „Photos“ ist von der iCloud-Sicherung ausgenommen (modules/no-backup). */
const folder = (scope: string) => new Directory(Paths.document, 'Photos', scope);
const fileOf = (scope: string, id: string) => new File(folder(scope), `${id}.jpg`);

export const photoUri = (scope: string, id: string) => fileOf(scope, id).uri;

/** Verkleinert und neu gespeichert: Ort und Kameradaten aus dem Original bleiben dabei nicht erhalten. */
export async function storePhoto(scope: string, id: string, uri: string): Promise<void> {
  const original = await ImageManipulator.manipulate(uri).renderAsync();
  const { width, height } = original;
  const small = Math.max(width, height) <= LONG_SIDE ? original
    : await ImageManipulator.manipulate(uri).resize(width > height ? { width: LONG_SIDE } : { height: LONG_SIDE }).renderAsync();
  const saved = new File((await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri);
  folder(scope).create({ intermediates: true, idempotent: true });
  await saved.move(fileOf(scope, id), { overwrite: true });
}

export async function storeBase64(scope: string, id: string, base64: string): Promise<void> {
  const temp = new File(Paths.cache, `photo-${id}`);
  try {
    await temp.write(base64, { encoding: 'base64' });
    await storePhoto(scope, id, temp.uri);
  } finally {
    discard(temp.uri);
  }
}

export const photoBase64 = (scope: string, id: string) => fileOf(scope, id).base64();

export function deletePhoto(scope: string, id: string) {
  const file = fileOf(scope, id);
  if (file.exists) file.delete();
}

export function deletePhotos(scope: string) {
  if (folder(scope).exists) folder(scope).delete();
}

export async function movePhoto(from: string, to: string, id: string): Promise<void> {
  folder(to).create({ intermediates: true, idempotent: true });
  await fileOf(from, id).move(fileOf(to, id), { overwrite: true });
}

export interface Picked {
  uri: string;
  date: number;
}

/** Legt die Kopie weg, die Kamera oder Auswahl im Zwischenspeicher angelegt haben. */
export function discard(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Den Zwischenspeicher leert iOS selbst.
  }
}

/** Die Auswahl gehört iOS: Die App sieht nur, was jemand antippt. null = Kamera nicht erlaubt, [] = abgebrochen */
export async function pickPhotos(from: 'camera' | 'library'): Promise<Picked[] | null> {
  const options = { mediaTypes: ['images'], exif: true, quality: 1 } satisfies ImagePicker.ImagePickerOptions;
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return null;
  const result = from === 'camera'
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: true, orderedSelection: true, selectionLimit: 20 });
  if (result.canceled) return [];
  return result.assets.map(({ uri, exif }) => ({ uri, date: from === 'camera' ? Date.now() : takenAt(exif, Date.now()) }));
}
