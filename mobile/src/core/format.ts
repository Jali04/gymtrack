// Zahlen und Einheiten. Gewichte werden immer in kg gespeichert, wie in der Web-App.

export type Unit = 'kg' | 'lbs';
export type Lang = 'de' | 'en';

export const LB_PER_KG = 2.2046226218;

/** Nimmt "82,5" und "82.5"; alles andere ergibt null. */
export function parseNum(v: string): number | null {
  const text = v.trim().replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(text) ? parseFloat(text) : null;
}

export function toKg(v: string, unit: Unit): number | null {
  const n = parseNum(v);
  if (n == null) return null;
  return unit === 'lbs' ? n / LB_PER_KG : n;
}

/** kg → Zahl in der Anzeige-Einheit, ohne Umrechnungsreste. */
export const weightIn = (kg: number, unit: Unit) =>
  parseFloat(unit === 'lbs' ? (kg * LB_PER_KG).toFixed(1) : kg.toFixed(2));

export function numberText(n: number, lang: Lang, digits = 2): string {
  const text = String(parseFloat(n.toFixed(digits)));
  return lang === 'de' ? text.replace('.', ',') : text;
}

/** kg → Zahl in der Anzeige-Einheit, ohne Einheit. */
export function weightText(kg: unknown, unit: Unit, lang: Lang): string {
  if (kg == null || kg === '') return '';
  const n = Number(kg);
  if (!Number.isFinite(n)) return '';
  return unit === 'lbs' ? numberText(n * LB_PER_KG, lang, 1) : numberText(n, lang, 2);
}

/** Sekunden → "0:45", "1:30", "1:02:05". */
export function clock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Nimmt "90" (Sekunden), "1:30" und "1:02:05". */
export function parseDuration(v: string): number | null {
  const parts = v.trim().split(':').map((p, i, all) => (p === '' && all.length > 1 ? 0 : parseNum(p)));
  if (parts.length > 3 || parts.some((p) => p == null)) return null;
  return Math.round((parts as number[]).reduce((sum, p) => sum * 60 + p, 0));
}

/** Zeit einer Strecke: "25" meint 25 Minuten und wird zu "25:00". null, wenn nicht lesbar. */
export function runTimeText(v: string): string | null {
  const text = v.trim();
  if (!text) return '';
  const sec = parseDuration(text.includes(':') ? text : `${text}:00`);
  return sec == null ? null : clock(sec);
}

/** Tempo in min/km als "5:30", '' wenn Strecke oder Zeit fehlt . */
export function paceText(km: unknown, time: unknown): string {
  const dist = Number(km);
  const sec = parseDuration(runTimeText(String(time ?? '')) || '');
  if (!(dist > 0) || !sec) return '';
  const pace = Math.round(sec / dist);
  return `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')}`;
}
