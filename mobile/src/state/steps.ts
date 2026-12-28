// Schritte und Läufe aus Apple Health. Alles bleibt auf dem Gerät, je Konto getrennt.
// Aus Apple Health merkt sich die App nichts, sie liest es jedes Mal neu.
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import type { HealthRun } from '../core/run';
import { HEALTH_DAYS, mergeSteps, PHONE_DAYS, type StepDays } from '../core/steps';
import { movement } from '../lib/movement';
import { storage, type StepSource } from './storage';
import { getState, scopeHooks, useApp } from './store';

const RUNS_BACK_MS = 365 * 86_400_000;

interface StepState {
  scope: string;
  /** null = noch nicht verbunden */
  source: StepSource | null;
  days: StepDays;
  runs: HealthRun[];
  /** Die Quelle hat zuletzt nicht geantwortet */
  failed: boolean;
  /** Seit dem Öffnen schon einmal gelesen. Vorher ist „nichts da“ noch keine Aussage. */
  read: boolean;
}

const load = (scope: string): StepState => ({ scope, source: storage.stepSource(scope), days: storage.steps(scope), runs: [], failed: false, read: false });

let state: StepState | null = null;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
/** Nach dem An- oder Abmelden gelten sofort die Angaben des anderen Kontos. */
function current(): StepState {
  const { scope } = getState();
  if (state?.scope !== scope) state = load(scope);
  return state;
}
function set(patch: Partial<StepState>) {
  state = { ...current(), ...patch };
  listeners.forEach((f) => f());
}

export const getSteps = current;

/** Zählt beim Trennen hoch: Eine Antwort, die danach noch kommt, gilt nicht mehr. */
let stops = 0;

async function readPhone(scope: string) {
  const before = stops;
  const fresh = await movement!.phoneSteps(PHONE_DAYS);
  if (stops !== before || getState().scope !== scope || current().source === 'health') return;
  const days = mergeSteps(current().days, fresh);
  storage.saveSteps(scope, days);
  set({ days, failed: false, read: true });
}
async function readHealth(scope: string) {
  const [days, runs] = await Promise.all([movement!.healthSteps(HEALTH_DAYS), movement!.healthRuns(Date.now() - RUNS_BACK_MS)]);
  if (getState().scope === scope && current().source === 'health') set({ days, runs, failed: false, read: true });
}

/** Holt den neuesten Stand. Bei gesperrtem Handy ist Apple Health zu, dann bleibt der alte stehen. */
export async function refreshSteps() {
  const { scope, source } = current();
  if (!movement || !source) return;
  try {
    await (source === 'health' ? readHealth(scope) : readPhone(scope));
  } catch {
    if (getState().scope === scope && AppState.currentState === 'active') set({ failed: true });
  }
}

function choose(scope: string, source: StepSource | null) {
  storage.saveStepSource(scope, source);
  set({ source, failed: false, ...(source === 'health' && { days: {}, read: false }) });
}

/** Zuerst Apple Health, dort zählt auch die Uhr mit. Geht das nicht, zählt das iPhone allein. */
export async function connectSteps(): Promise<StepSource | 'empty' | 'denied'> {
  const { scope } = current();
  if (!movement) return 'denied';
  const has = movement.sources();
  let empty = false;
  if (has.health) {
    try {
      await movement.askHealth();
      // Ob jemand abgelehnt hat, sagt iOS nicht. Ohne einen einzigen Tag ist der Schrittzähler besser.
      empty = has.phone && !Object.keys(await movement.healthSteps(HEALTH_DAYS)).length;
      if (getState().scope !== scope) return 'denied';
      if (!empty) {
        choose(scope, 'health');
        await refreshSteps();
        return 'health';
      }
    } catch {
      // Ohne die Berechtigung von Apple, zum Beispiel selbst installiert: weiter mit dem Schrittzähler.
    }
  }
  if (!has.phone) return 'denied';
  try {
    // Die Abfrage selbst löst die Frage von iOS aus.
    await readPhone(scope);
    if (getState().scope !== scope) return 'denied';
    if (current().source === 'health') set({ days: storage.steps(scope), runs: [] });
    choose(scope, 'phone');
    await refreshSteps();
    return empty ? 'empty' : 'phone';
  } catch {
    return 'denied';
  }
}

/** Liest nichts mehr und entfernt, was sich die App vom Schrittzähler gemerkt hat. */
export function disconnectSteps() {
  stops++;
  const { scope } = current();
  storage.saveStepSource(scope, null);
  storage.saveSteps(scope, null);
  set({ source: null, days: {}, runs: [], failed: false, read: false });
}

AppState.addEventListener('change', (now) => {
  if (now === 'active') void refreshSteps();
});
// Beim Übernehmen ins Konto wandern Quelle und gemerkte Tage mit.
scopeHooks.adopted.push(() => {
  state = null;
  set({});
  void refreshSteps();
});

export function useSteps(): StepState {
  const scope = useApp((s) => s.scope);
  useEffect(() => void refreshSteps(), [scope]);
  return useSyncExternalStore(subscribe, current, current);
}
