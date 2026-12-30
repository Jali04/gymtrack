import { Directory, File, Paths } from 'expo-file-system';
import { Platform, Share } from 'react-native';

const folder = () => new Directory(Paths.cache, 'export');
/** Auch beim App-Start: Wurde die App im Teilen-Menü beendet, liegt die Datei noch da. */
export function clearExports() {
  try {
    if (folder().exists) folder().delete();
  } catch {
    // Der nächste Start versucht es wieder.
  }
}

/** Öffnet das Teilen-Menü mit einer Datei. Danach verschwindet sie wieder vom Zwischenspeicher. */
export async function shareFile(name: string, content: string, encoding: 'utf8' | 'base64' = 'utf8'): Promise<void> {
  clearExports();
  folder().create({ idempotent: true });
  try {
    const file = new File(folder(), name);
    await file.write(content, { encoding });
    await Share.share({ url: file.uri });
  } finally {
    clearExports();
  }
}

/** null = abgebrochen */
export async function pickFile(): Promise<Uint8Array | null> {
  const picked = await File.pickFileAsync({});
  if (picked.canceled) return null;
  const bytes = await picked.result.bytes();
  try {
    // iOS legt eine Kopie an. Sie enthält Gesundheitsdaten.
    if (Platform.OS === 'ios') picked.result.delete();
  } catch {
    // Der Ordner für Zwischenspeicher wird von iOS selbst geleert.
  }
  return bytes;
}
