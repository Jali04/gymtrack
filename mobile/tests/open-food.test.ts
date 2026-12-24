// Open Food Facts: Barcodes prüfen und Antworten lesen. Gefragt wird hier nie wirklich.
import { readFileSync } from 'fs';
import { join } from 'path';

import { findByBarcode, normalizeBarcode, ownFood, searchOnline, toFoundFood, type FoodSource } from '../src/core/open-food';
import type { Library } from '../src/core/types';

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
  });
  it('ohne Namen bleiben die Werte, widersprüchliche Kalorien bleiben offen', () => {
    expect(toFoundFood({ brands: 'X', nutriments: skyr.nutriments }, 'de')).toMatchObject({ name: '', per: { calories: 63 } });
    const kcal = (nutriments: object) => toFoundFood({ product_name: 'A', nutriments }, 'de')!.per.calories;
    expect([kcal({ 'energy-kcal_100g': 0, 'energy-kj_100g': 105 }), kcal({ 'energy-kcal_100g': 1500, energy_100g: 1500 }), kcal({ 'energy-kcal_100g': 100, energy_100g: 420 })]).toEqual([undefined, undefined, 100]);
  });
  it('findet das eigene Lebensmittel über Barcode oder Name mit gleichen Werten', () => {
    const food = (id: string, calories: number, size = 100) => ({ id, name: 'Skyr', custom: true, per: { calories, protein: 11, carbs: 4, fat: 0.2, size } });
    const lib = { food_library: [food('natur', 63), food('vanille', 90), food('stueck', 63, 1)] } as unknown as Library;
    const own = (per: object, code?: string) => ownFood(lib, { 1: 'vanille', 2: 'weg', 3: 'stueck' }, { name: 'Skyr', per, code })?.id;
    expect([own({ calories: 70, protein: 10 }), own({ calories: 88 }), own({ calories: 200 }), own({ calories: 63, carbs: 9 }), own({})]).toEqual(['natur', 'vanille', undefined, undefined, undefined]);
    // Berichtigte Werte gelten weiter, ein gelöschtes oder unklares Lebensmittel nicht.
    expect([own({ calories: 63 }, '1'), own({}, '2'), own({}, '3')]).toEqual(['vanille', undefined, undefined]);
  });
  it('Kaputtes', () => {
    const odd = toFoundFood({ product_name: `a\u0000b${'x'.repeat(76)}😀😀` }, 'de')!.name;
    expect(odd.startsWith('a bx')).toBe(true);
    expect(() => encodeURIComponent(odd)).not.toThrow();
    for (const x of [null, 'x', [], {}, { product_name: 5 }, { product_name: ' ', brands: 'X' }]) expect(toFoundFood(x, 'de')).toBeNull();
    expect(toFoundFood({ product_name: 'A', nutriments: 'x' }, 'de')?.per.calories).toBeUndefined();
    expect(toFoundFood({ product_name: 'A'.repeat(200) }, 'de')?.name).toHaveLength(80);
  });
});

describe('Anfragen', () => {
  it('schickt nur die Nummer oder den Suchbegriff', async () => {
    const one = answer(200, { status: 1, product: skyr });
    expect((await findByBarcode(one.source, '4006381333931', 'de'))?.name).toBe('Skyr Natur (Milbona)');
    const many = answer(200, { products: [skyr, skyr, { ...skyr, nutriments: { 'energy-kcal_100g': 80 } }, { product_name: 'Ohne Werte' }] });
    expect(await searchOnline(many.source, ' skyr & co ', 'de')).toHaveLength(2);
    expect(one.calls[0][0]).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/4006381333931\.json\?fields=[a-z_,]+$/);
    expect(many.calls[0][0]).toContain('search_terms=skyr%20%26%20co&');
    expect(many.calls[0][1].headers).toEqual({ 'User-Agent': 'DSCPLN/1' });
  });
  it('unterscheidet unbekannt, überlastet und gescheitert', async () => {
    expect(await findByBarcode(answer(404, {}).source, '1', 'de')).toBeNull();
    expect(await findByBarcode(answer(200, { status: 0 }).source, '1', 'de')).toBeNull();
    for (const status of [429, 500, 502, 503]) await expect(searchOnline(answer(status, {}).source, 'x', 'de')).rejects.toMatchObject({ reason: 'busy' });
    for (const body of [400, 200]) await expect(searchOnline(answer(body, {}).source, 'x', 'de')).rejects.toMatchObject({ reason: 'failed' });
    const stop = new AbortController();
    const hanging = findByBarcode({ fetch: (_, init) => new Promise((_ok, fail) => init.signal!.addEventListener('abort', () => fail(new Error('weg')))) }, '1', 'de', stop.signal);
    stop.abort();
    await expect(hanging).rejects.toMatchObject({ reason: 'failed' });
    await expect(findByBarcode({ fetch: async () => { throw new Error('offline'); } }, '1', 'de')).rejects.toMatchObject({ reason: 'failed' });
  });
});

it('Kamera nur für Barcodes, ohne Mikrofon', () => {
  const config = readFileSync(join(__dirname, '../app.config.ts'), 'utf8');
  expect(config).toContain('microphonePermission: false');
  for (const lang of ['de', 'en']) expect(JSON.parse(readFileSync(join(__dirname, `../config/locales/${lang}.json`), 'utf8')).ios.NSCameraUsageDescription).toMatch(/barcodes/i);
});
