import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Aktueller Tag. Springt um Mitternacht um, spätestens wenn man die App wieder öffnet. */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const update = () => {
      const now = new Date();
      setToday((old) => (old.toDateString() === now.toDateString() ? old : now));
    };
    const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1).getTime();
    const timer = setTimeout(update, Math.max(0, midnight - Date.now()) + 1000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && update());
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [today]);
  return today;
}
