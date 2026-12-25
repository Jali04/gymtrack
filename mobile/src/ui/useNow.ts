import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export const TICK_MS = 250;

/** Aktuelle Zeit, jede Sekunde neu und sofort nach der Rückkehr in die App. */
export function useNow(active = true): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, TICK_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && tick());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [active]);
  return now;
}
