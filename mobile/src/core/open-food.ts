// Lebensmittel aus Open Food Facts (Lizenz ODbL). Gefragt wird nur, wenn jemand scannt oder auf „Online suchen“ tippt.
import type { Lang } from './format';
import { foodsNamed, isUnclear, NUTRIENTS } from './nutrition';
import type { Food, Library, Nutrients } from './types';

/** Werte je 100 g. Was fehlt, bleibt offen: Fehlend heißt nicht null. */
export interface FoundFood {
  /** Barcode, wenn bekannt */
  code?: string;
  /** Leer, wenn dort nur Werte stehen */
  name: string;
  per: Partial<Nutrients>;
}

/** Nur Ziffern mit richtiger Prüfziffer. iOS lässt die führende Null bei 13 Stellen weg. */
export function normalizeBarcode(raw: string): string | null {
  const digits = raw.replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12,13})$/.test(digits)) return null;
  const code = digits.length === 12 ? `0${digits}` : digits;
  const [check, ...rest] = [...code].map(Number).reverse();
  const sum = rest.reduce((a, n, i) => a + n * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === check ? code : null;
}

type Raw = Record<string, unknown>;
// Steuerzeichen nimmt die Datenbank nicht an.
// eslint-disable-next-line no-control-regex
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim() : '');
/** Kürzt, ohne ein Emoji zu halbieren: Der Rest ließe sich nicht mehr als Adresse schreiben. */
const short = (v: string) => v.slice(0, 80).replace(/[\ud800-\udbff]$/, '').trim();
function number(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return n >= 0 && n <= 10_000 ? n : undefined;
}
const tenth = (n: number | undefined) => (n == null ? undefined : Math.round(n * 10) / 10);

/** null, wenn weder Name noch Kalorien da sind. Felder ohne `_100g` können sich auf eine Portion beziehen und zählen nicht. */
export function toFoundFood(raw: unknown, lang: Lang): FoundFood | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Raw;
  const [de, plain, en] = [p.product_name_de, p.product_name, p.product_name_en].map(text);
  const name = lang === 'de' ? de || plain || en : en || plain || de;
  const brand = name && text(Array.isArray(p.brands) ? p.brands[0] : text(p.brands).split(',')[0]);
  const withBrand = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} (${brand})` : name;
  const nut = (p.nutriments && typeof p.nutriments === 'object' ? p.nutriments : {}) as Raw;
  const kj = number(nut['energy-kj_100g']) ?? number(nut.energy_100g);
  const given = number(nut['energy-kcal_100g']);
  const fromKj = kj == null ? undefined : kj / 4.184;
  // Oft steht der kJ-Wert im kcal-Feld oder umgekehrt. Dann lieber nachfragen.
  const conflict = given != null && fromKj != null && Math.abs(given - fromKj) > Math.max(5, fromKj * 0.1);
  const kcal = conflict ? undefined : given ?? fromKj;
  if (!name && kcal == null) return null;
  const code = normalizeBarcode(String(p.code ?? ''));
  return {
    ...(code && { code }),
    name: short(withBrand.length > 80 ? name : withBrand),
    per: {
      calories: kcal == null ? undefined : Math.round(kcal),
      protein: tenth(number(nut.proteins_100g)), carbs: tenth(number(nut.carbohydrates_100g)), fat: tenth(number(nut.fat_100g)),
    },
  };
}

/** Zwei Sorten heißen dort oft gleich. Nur mit ungefähr gleichen Werten ist es dasselbe Lebensmittel. */
const isSameFood = (found: FoundFood, mine: Food) => found.per.calories != null && mine.per.size === 100 && NUTRIENTS.every((k) => {
  const value = found.per[k];
  return value == null || Math.abs(value - mine.per[k]) <= (k === 'calories' ? Math.max(10, mine.per[k] * 0.1) : 2);
});

/** Barcode → Kennung des eigenen Lebensmittels */
export type Products = Record<string, string>;
export const foodOfCode = (lib: Library, products: Products, code?: string): Food | undefined =>
  (code ? lib.food_library?.find((x) => x.id === products[code] && !isUnclear(x)) : undefined);
/** Das eigene Lebensmittel zu etwas, das online gefunden wurde */
export const ownFood = (lib: Library, products: Products, found: FoundFood): Food | undefined =>
  foodOfCode(lib, products, found.code) ?? (found.name ? foodsNamed(lib, found.name).find((x) => isSameFood(found, x)) : undefined);

/** `busy`: zu viele Anfragen, oder Open Food Facts ist überlastet */
export class FoodSearchError extends Error {
  constructor(readonly reason: 'busy' | 'failed') {
    super(reason);
  }
}

const HOST = 'https://world.openfoodfacts.org';
const FIELDS = 'fields=code,product_name,product_name_de,product_name_en,brands,nutriments';
const TIMEOUT = 12_000;

export interface FoodSource {
  fetch: (url: string, init: RequestInit) => Promise<Pick<Response, 'status' | 'ok' | 'json'>>;
  /** Open Food Facts bittet darum, dass sich Apps mit Namen melden. */
  userAgent?: string;
}

async function load({ fetch, userAgent }: FoodSource, path: string, signal?: AbortSignal): Promise<Raw | null> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  const timer = setTimeout(abort, TIMEOUT);
  signal?.addEventListener('abort', abort);
  try {
    const res = await fetch(HOST + path, { signal: stop.signal, headers: userAgent ? { 'User-Agent': userAgent } : undefined });
    if (res.status === 404) return null;
    if (res.status === 429 || res.status >= 500) throw new FoodSearchError('busy');
    if (!res.ok) throw new FoodSearchError('failed');
    return (await res.json()) as Raw | null;
  } catch (e) {
    throw e instanceof FoodSearchError ? e : new FoodSearchError('failed');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

/** null, wenn es das Produkt dort nicht gibt */
export async function findByBarcode(source: FoodSource, code: string, lang: Lang, signal?: AbortSignal): Promise<FoundFood | null> {
  const data = await load(source, `/api/v2/product/${encodeURIComponent(code)}.json?${FIELDS}`, signal);
  const found = toFoundFood(data?.product, lang);
  return found && { ...found, code };
}

export async function searchOnline(source: FoodSource, query: string, lang: Lang, signal?: AbortSignal): Promise<FoundFood[]> {
  const data = await load(source, `/cgi/search.pl?search_terms=${encodeURIComponent(query.trim().slice(0, 80))}&search_simple=1&action=process&json=1&page_size=20&${FIELDS}`, signal);
  if (!data) return [];
  if (!Array.isArray(data.products)) throw new FoodSearchError('failed');
  const seen = new Set<string>();
  return data.products.flatMap((raw): FoundFood[] => {
    const found = toFoundFood(raw, lang);
    const key = `${found?.name}|${found?.per.calories}`;
    if (!found?.name || found.per.calories == null || seen.has(key)) return [];
    seen.add(key);
    return [found];
  });
}
