// Nur für die Vorschau im Browser: Die Bilder leben bis zum Neuladen.
const kept = new Map<string, string>();
const key = (scope: string, id: string) => `${scope}/${id}`;

export interface Picked {
  uri: string;
  date: number;
}

export const photoUri = (scope: string, id: string) => kept.get(key(scope, id)) ?? '';
export const storePhoto = async (scope: string, id: string, uri: string) => void kept.set(key(scope, id), uri);
export const storeBase64 = async (scope: string, id: string, base64: string) => void kept.set(key(scope, id), `data:image/jpeg;base64,${base64}`);
export const photoBase64 = async (scope: string, id: string) => photoUri(scope, id).split(',')[1] ?? '';
export const deletePhoto = (scope: string, id: string) => void kept.delete(key(scope, id));
export const deletePhotos = (scope: string) => [...kept.keys()].filter((k) => k.startsWith(`${scope}/`)).forEach((k) => kept.delete(k));
export const copyPhoto = async (from: string, to: string, id: string) => void kept.set(key(to, id), photoUri(from, id));
export const clearPhotoCache = () => {};
export const discard = () => {};
export const pickPhotos = (_from: 'camera' | 'library') => new Promise<Picked[] | null>((done) => {
  const input = document.createElement('input');
  Object.assign(input, { type: 'file', accept: 'image/*', multiple: true });
  input.oncancel = () => done([]);
  input.onchange = async () => done(await Promise.all([...(input.files ?? [])].map((file) => new Promise<Picked>((ok) => {
    const reader = new FileReader();
    reader.onload = () => ok({ uri: String(reader.result), date: file.lastModified });
    reader.readAsDataURL(file);
  }))));
  input.click();
});
