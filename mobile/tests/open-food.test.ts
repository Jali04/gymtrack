// Open Food Facts: Barcodes prüfen und Antworten lesen. Gefragt wird hier nie wirklich.
import { readFileSync } from 'fs';
import { join } from 'path';

import { findByBarcode, isComplete, normalizeBarcode, searchOnline, toFoundFood, type FoodSource } from '../src/core/open-food';

const answer = (status: number, body: unknown) => {
  const calls: [string, RequestInit][] = [];
  const source: FoodSource = { userAgent: 'DSCPLN/1', fetch: async (url, init) => (calls.push([url, init]), { status, ok: status < 300, json: async () => body }) };
  return { source, calls };
};
const skyr = { code: '1', product_name_de: 'Skyr  Natur', product_name: 'Skyr', brands: 'Milbona, Lidl', nutriments: { 'energy-kcal_100g': 63.4, proteins_100g: '11', carbohydrates_100g: 4.04, fat_100g: 0 } };

it('Barcodes: Prüfziffer, führende Null, Unfug', () => {
  expect(['4006381333931', '40 0638 1333931', '036000291452', '0036000291452', '96385074'].map(normalizeBarcode)).toEqual(['4006381333931', '4006381333931', '0036000291452', '0036000291452', '96385074']);
  expect(['4006381333932', '12345678', '', 'abc', '123', '40063813339310', '../../x'].map(normalizeBarcode)).toEqual([null, null, null, null, null, null, null]);
});

describe('Produkte', () => {
  it('Name mit Marke, Werte je 100 g', () => {
    expect(toFoundFood(skyr, 'de')).toEqual({ name: 'Skyr Natur (Milbona)', per: { calories: 63, protein: 11, carbs: 4, fat: 0 } });
    expect(toFoundFood({ ...skyr, brands: ['Skyr'] }, 'en')?.name).toBe('Skyr');
  });
  it('Fehlendes bleibt offen, auch wenn es Werte je Portion gibt', () => {
    const found = toFoundFood({ product_name: 'Riegel', nutriments: { 'energy-kcal': 200, 'energy-kj_100g': 1674, proteins: 9, fat_100g: -1, carbohydrates_100g: 'x' } }, 'de')!;
    expect(found.per).toEqual({ calories: 400, protein: undefined, carbs: undefined, fat: undefined });
    expect([isComplete(found.per), isComplete(toFoundFood(skyr, 'de')!.per)]).toEqual([false, true]);
  });
  it('Kaputtes', () => {
    for (const x of [null, 'x', [], {}, { product_name: 5 }, { product_name: ' ' }]) expect(toFoundFood(x, 'de')).toBeNull();
    expect(toFoundFood({ product_name: 'A', nutriments: 'x' }, 'de')?.per.calories).toBeUndefined();
    expect(toFoundFood({ product_name: 'A'.repeat(200) }, 'de')?.name).toHaveLength(80);
  });
});

describe('Anfragen', () => {
  it('schickt nur die Nummer oder den Suchbegriff', async () => {
    const one = answer(200, { status: 1, product: skyr });
    expect((await findByBarcode(one.source, '4006381333931', 'de'))?.name).toBe('Skyr Natur (Milbona)');
    const many = answer(200, { products: [skyr, skyr, { product_name: 'Ohne Werte' }] });
    expect(await searchOnline(many.source, ' skyr & co ', 'de')).toHaveLength(1);
    expect(one.calls[0][0]).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/4006381333931\.json\?fields=[a-z_,]+$/);
    expect(many.calls[0][0]).toContain('search_terms=skyr%20%26%20co&');
    expect(many.calls[0][1].headers).toEqual({ 'User-Agent': 'DSCPLN/1' });
  });
  it('unterscheidet unbekannt, überlastet und gescheitert', async () => {
    expect(await findByBarcode(answer(404, {}).source, '1', 'de')).toBeNull();
    expect(await findByBarcode(answer(200, { status: 0 }).source, '1', 'de')).toBeNull();
    for (const status of [429, 503]) await expect(searchOnline(answer(status, {}).source, 'x', 'de')).rejects.toMatchObject({ reason: 'busy' });
    for (const body of [500, 200]) await expect(searchOnline(answer(body, {}).source, 'x', 'de')).rejects.toMatchObject({ reason: 'failed' });
    await expect(findByBarcode({ fetch: async () => { throw new Error('offline'); } }, '1', 'de')).rejects.toMatchObject({ reason: 'failed' });
  });
});

it('Kamera nur für Barcodes, ohne Mikrofon', () => {
  const config = readFileSync(join(__dirname, '../app.config.ts'), 'utf8');
  expect(config).toContain('microphonePermission: false');
  for (const lang of ['de', 'en']) expect(JSON.parse(readFileSync(join(__dirname, `../config/locales/${lang}.json`), 'utf8')).ios.NSCameraUsageDescription).toMatch(/barcodes/i);
});
