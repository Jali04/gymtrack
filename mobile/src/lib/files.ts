import { Directory, File, Paths } from 'expo-file-system';
import { Platform, Share } from 'react-native';

/** Öffnet das Teilen-Menü mit einer Datei. Danach verschwindet sie wieder vom Zwischenspeicher. */
export async function shareFile(name: string, text: string): Promise<void> {
  const folder = new Directory(Paths.cache, 'export');
  const clear = () => {
    if (folder.exists) folder.delete();
  };
  clear();
  folder.create();
  try {
    const file = new File(folder, name);
    file.write(text);
    await Share.share({ url: file.uri });
  } finally {
    clear();
  }
}

/** null = abgebrochen */
export async function pickFile(): Promise<Uint8Array | null> {
  const picked = await File.pickFileAsync({});
  if (picked.canceled) return null;
  try {
    return await picked.result.bytes();
  } finally {
    // iOS legt eine Kopie an. Sie enthält Gesundheitsdaten.
    if (Platform.OS === 'ios') picked.result.delete();
  }
}
