// Anmelde-Sitzung im iOS-Schlüsselbund bzw. Android Keystore statt im normalen
// Speicher. Große Werte werden aufgeteilt, weil der Schlüsselbund nur kleine
// Einträge zuverlässig speichert.
import * as SecureStore from 'expo-secure-store';

import { kv } from './kv';

const CHUNK = 1800;
const INSTALLED = 'installed';
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const safe = (key: string) => key.replace(/[^\w.-]/g, '_');

async function chunkCount(key: string): Promise<number> {
  return Number(await SecureStore.getItemAsync(`${key}.n`, options)) || 0;
}

async function removeItem(rawKey: string): Promise<void> {
  const key = safe(rawKey);
  const count = await chunkCount(key);
  // Die Anzahl zuletzt: Bricht das Löschen ab, findet der nächste Versuch den Rest noch.
  for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${key}.${i}`, options);
  await SecureStore.deleteItemAsync(`${key}.n`, options);
}

export const sessionStorage = {
  async getItem(rawKey: string): Promise<string | null> {
    // Der Schlüsselbund überlebt das Löschen der App. Nach einer
    // Neuinstallation soll niemand unbemerkt angemeldet sein.
    if (!kv.get(INSTALLED)) {
      await removeItem(rawKey);
      kv.set(INSTALLED, '1');
      return null;
    }
    const key = safe(rawKey);
    const count = await chunkCount(key);
    if (!count) return null;
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}.${i}`, options)),
    );
    return parts.some((p) => p == null) ? null : parts.join('');
  },

  async setItem(rawKey: string, value: string): Promise<void> {
    const key = safe(rawKey);
    const before = await chunkCount(key);
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, 'g')) ?? [];
    for (let i = 0; i < parts.length; i++) await SecureStore.setItemAsync(`${key}.${i}`, parts[i], options);
    await SecureStore.setItemAsync(`${key}.n`, String(parts.length), options);
    for (let i = parts.length; i < before; i++) await SecureStore.deleteItemAsync(`${key}.${i}`, options);
    kv.set(INSTALLED, '1');
  },

  removeItem,
};
