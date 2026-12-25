// Welche Muskeln eine Übung trainiert, gleich wie js/muscles.js.
import { CATEGORY_MUSCLES, LEGACY_GROUPS, MUSCLE_GROUPS, MUSCLE_KEYWORDS, SPECIFIC_MUSCLES, type MuscleShares } from './muscle-data';
import type { Exercise, Library } from './types';

const GROUP_IDS = MUSCLE_GROUPS.map((g) => g.id);
const GROUP_OF = new Map([
  ...GROUP_IDS.map((id) => [id, id] as const),
  ...Object.entries(SPECIFIC_MUSCLES).flatMap(([group, muscles]) => muscles.map(({ id }) => [id, group] as const)),
]);
const DELTS = ['delts_front', 'delts_side', 'delts_rear'];

/** Gruppe hinter einer Gruppe, einem Einzelmuskel ("m_…") oder einem eigenen Muskel ("c_…"). */
function groupOf(lib: Library, id: string): string | undefined {
  const own = lib.profile.settings.customMuscles;
  const group = GROUP_OF.get(id) ?? (Array.isArray(own) ? own.find((m) => m?.id === id)?.group : undefined);
  return group && GROUP_IDS.includes(group) ? group : undefined;
}

/** Übersetzt alte Gruppen, behält Einzelmuskeln und verwirft Unbekanntes. */
export function readSelection(lib: Library, stored: unknown, hint: MuscleShares = {}): MuscleShares {
  const out: MuscleShares = {};
  if (!stored || typeof stored !== 'object') return out;
  for (const [id, value] of Object.entries(stored)) {
    const weight = Number(value) || 0;
    const heads = id === 'shoulders' ? DELTS.filter((h) => hint[h]) : [];
    for (const to of heads.length ? heads : Object.hasOwn(LEGACY_GROUPS, id) ? LEGACY_GROUPS[id] : [id]) {
      if (weight > 0 && groupOf(lib, to)) out[to] = Math.max(out[to] ?? 0, weight);
    }
  }
  return out;
}

/** Anteile je Gruppe. Treffen mehrere Einzelmuskeln dieselbe, zählt der höchste. */
export function groupShares(lib: Library, selection: MuscleShares): MuscleShares {
  const out: MuscleShares = {};
  for (const [id, weight] of Object.entries(selection)) {
    const group = groupOf(lib, id);
    if (group) out[group] = Math.max(out[group] ?? 0, weight);
  }
  return out;
}

const normalized = (s: string) => ` ${s.toLowerCase().replace(/[-_/.,()+]+/g, ' ').replace(/\s+/g, ' ').trim()} `;

function byKeyword(text: string): MuscleShares | undefined {
  const name = normalized(text);
  return MUSCLE_KEYWORDS.find(([keys]) => keys.some((k) => name.includes(k)))?.[1];
}

type Named = Pick<Exercise, 'name' | 'category'>;

const guessed = ({ name, category }: Named): MuscleShares =>
  byKeyword(name) ?? (category ? byKeyword(category) : undefined) ?? CATEGORY_MUSCLES[category] ?? {};

/** Selbst gewählt, sonst null */
export function ownMuscles(lib: Library, ex: Exercise): MuscleShares | null {
  const own = readSelection(lib, lib.profile.exerciseFlags[ex.id]?.muscles, guessed(ex));
  return Object.keys(own).length ? own : null;
}

/** Was ohne eigene Auswahl gilt: frühere Zuordnung der Kategorie, sonst am Namen erkannt. */
export function detectedMuscles(lib: Library, ex: Named): MuscleShares {
  const stored = lib.profile.settings.categoryMuscles;
  const fromCategory = readSelection(lib, stored && typeof stored === 'object' ? stored[ex.category] : undefined);
  return Object.keys(fromCategory).length ? fromCategory : guessed(ex);
}

const without = (lib: Library, selection: MuscleShares, group: string): MuscleShares =>
  Object.fromEntries(Object.entries(selection).filter(([id]) => groupOf(lib, id) !== group));

/** Nicht, Hauptmuskel, Nebenmuskel und wieder von vorn. Gewählte Einzelmuskeln der Gruppe wechseln mit. */
export function cycleMuscle(lib: Library, selection: MuscleShares, group: string): MuscleShares {
  const weight = groupShares(lib, selection)[group] ?? 0;
  const others = without(lib, selection, group);
  const next = !weight ? 1 : weight >= 1 ? 0.5 : 0;
  if (!next) return others;
  const chosen = weight ? Object.keys(selection).filter((id) => groupOf(lib, id) === group) : [group];
  return { ...others, ...Object.fromEntries(chosen.map((id) => [id, next])) };
}

/** Einzelmuskeln einer Gruppe: der Katalog und eigene aus der Web-App */
export function singleMuscles(lib: Library, group: string): { id: string; de: string; en: string }[] {
  const own = lib.profile.settings.customMuscles;
  return [
    ...SPECIFIC_MUSCLES[group],
    ...(Array.isArray(own) ? own : []).flatMap((m) =>
      (typeof m?.id === 'string' && typeof m.name === 'string' && m.name && groupOf(lib, m.id) === group ? [{ id: m.id, de: m.name, en: m.name }] : [])),
  ];
}

/**
 * Einzelmuskel wechseln wie eine Gruppe. Der erste ersetzt die ganze Gruppe mit demselben Anteil,
 * nach dem letzten gilt sie wieder als Ganzes, mit dem Anteil `whole` von vorher.
 */
export function cycleSingle(lib: Library, selection: MuscleShares, id: string, whole = 1): MuscleShares {
  const group = groupOf(lib, id);
  if (!group) return selection;
  const { [id]: had = 0, [group]: asGroup, ...rest } = selection;
  const next = !had ? (asGroup ?? 1) : had >= 1 ? 0.5 : 0;
  if (next) return { ...rest, [id]: next };
  return groupShares(lib, rest)[group] ? rest : { ...rest, [group]: asGroup ?? whole };
}
