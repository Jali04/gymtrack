// Gerätespeicher (SQLite). Synchron, damit ein Satz schon gespeichert ist,
// bevor iOS die App im Hintergrund beendet.
import Storage from 'expo-sqlite/kv-store';

export const kv = {
  get: (key: string) => Storage.getItemSync(key),
  set: (key: string, value: string) => Storage.setItemSync(key, value),
  remove: (key: string) => {
    Storage.removeItemSync(key);
  },
};
