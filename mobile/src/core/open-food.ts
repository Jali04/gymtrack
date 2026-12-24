// Lebensmittel aus Open Food Facts (Lizenz ODbL). Gefragt wird nur, wenn jemand scannt oder auf „Online suchen“ tippt.
import type { Lang } from './format';
import { NUTRIENTS } from './nutrition';
import type { Nutrients } from './types';

/** Werte je 100 g. Was fehlt, bleibt offen: Fehlend heißt nicht null. */
export interface FoundFood {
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
const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
function number(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return n >= 0 && n <= 10_000 ? n : undefined;
}
const tenth = (n: number | undefined) => (n == null ? undefined : Math.round(n * 10) / 10);

/** null, wenn der Name fehlt. Felder ohne `_100g` können sich auf eine Portion beziehen und zählen nicht. */
export function toFoundFood(raw: unknown, lang: Lang): FoundFood | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Raw;
  const [de, plain, en] = [p.product_name_de, p.product_name, p.product_name_en].map(text);
  const name = lang === 'de' ? de || plain || en : en || plain || de;
  if (!name) return null;
  const brand = text(Array.isArray(p.brands) ? p.brands[0] : text(p.brands).split(',')[0]);
  const withBrand = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} (${brand})` : name;
  const nut = (p.nutriments && typeof p.nutriments === 'object' ? p.nutriments : {}) as Raw;
  const kj = number(nut['energy-kj_100g']) ?? number(nut.energy_100g);
  const kcal = number(nut['energy-kcal_100g']) ?? (kj == null ? undefined : kj / 4.184);
  return {
    name: (withBrand.length > 80 ? name : withBrand).slice(0, 80),
    per: {
      calories: kcal == null ? undefined : Math.round(kcal),
      protein: tenth(number(nut.proteins_100g)), carbs: tenth(number(nut.carbohydrates_100g)), fat: tenth(number(nut.fat_100g)),
    },
  };
}

export const isComplete = (per: Partial<Nutrients>) => NUTRIENTS.every((k) => per[k] != null);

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
    if (res.status === 429 || res.status === 503) throw new FoodSearchError('busy');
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
  return toFoundFood(data?.product, lang);
}

export async function searchOnline(source: FoodSource, query: string, lang: Lang, signal?: AbortSignal): Promise<FoundFood[]> {
  const data = await load(source, `/cgi/search.pl?search_terms=${encodeURIComponent(query.trim().slice(0, 80))}&search_simple=1&action=process&json=1&page_size=20&${FIELDS}`, signal);
  if (!data) return [];
  if (!Array.isArray(data.products)) throw new FoodSearchError('failed');
  const seen = new Set<string>();
  return data.products.flatMap((raw): FoundFood[] => {
    const found = toFoundFood(raw, lang);
    if (!found || found.per.calories == null || seen.has(found.name)) return [];
    seen.add(found.name);
    return [found];
  });
}
