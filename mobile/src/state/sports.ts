// Laufende Einheit einer eigenen Sportart. Die Zeit ergibt sich aus Anfang und Pausen, es läuft also nichts im Hintergrund.
import { newUnit, pauseUnit, resumeUnit, spanFrom, sportOf, unitWorkout, withUnit, type LiveUnit, type UnitData } from '../core/sports';
import { mergeItem } from '../core/edits';
import type { Sport, Workout } from '../core/types';
import { uid } from '../core/workout';
import { addWorkout, deleteItem, fullLibrary, getState, isReady, saveItem, setUnit, updateWorkout } from './store';

const change = (edit: (unit: LiveUnit) => LiveUnit) => {
  const { unit } = getState();
  if (unit) setUnit(edit(unit));
};

export const unitActions = {
  /** Startet nur, wenn nicht schon etwas läuft. */
  start(sport: Sport): boolean {
    if (!isReady(getState()) || getState().unit || getState().current) return false;
    setUnit(newUnit(uid(), sport, Date.now()));
    return true;
  },
  pause: () => change((u) => pauseUnit(u, Date.now())),
  resume: () => change((u) => resumeUnit(u, Date.now())),
  edit: (patch: Pick<LiveUnit, 'inputs' | 'effort' | 'minutes'>) => change((u) => ({ ...u, ...patch })),
  discard: () => setUnit(null),
  /** `corrected`: Dauer von Hand, dann zählt sie ab dem Start. */
  finish(sport: Sport, data: UnitData, corrected: boolean): Workout | null {
    const { unit } = getState();
    if (!unit || !isReady(getState())) return null;
    const now = Date.now();
    const span = corrected ? spanFrom(unit.startedAt, data.secs, now) : { startTime: unit.startedAt, endTime: Math.max(unit.pausedAt ?? now, unit.startedAt + data.secs * 1000) };
    const workout = unitWorkout(sport, data, { id: unit.id, ...span });
    addWorkout(workout);
    setUnit(null);
    return workout;
  },
};

/** Von Hand eingetragen */
export const logUnit = (sport: Sport, data: UnitData, span: { startTime: number; endTime: number }) => addWorkout(unitWorkout(sport, data, { id: uid(), ...span }));
export function correctUnit(id: string, data: UnitData, opened: UnitData) {
  const saved = fullLibrary(getState()).workouts.find((w) => w.id === id);
  if (saved) updateWorkout(withUnit(saved, data, opened));
}

export const saveSport = (sport: Sport) => saveItem('sports', sport);
/** Auf dem neuesten Stand ändern: Vielleicht hat inzwischen ein anderes Gerät etwas geändert. */
export function patchSport(id: string, patch: Partial<Sport>) {
  const now = sportOf(fullLibrary(getState()), id);
  if (now) saveItem('sports', { ...now, ...patch });
}
/** Aus dem Formular: Nur was hier geändert wurde, ersetzt den neuesten Stand. */
export function changeSport(opened: Sport, edited: Sport) {
  const now = sportOf(fullLibrary(getState()), opened.id);
  saveItem('sports', now ? mergeItem(opened, edited, now) : edited);
}
export const deleteSport = (id: string) => deleteItem('sports', id);
