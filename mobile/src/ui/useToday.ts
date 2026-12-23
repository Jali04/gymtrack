import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Aktueller Tag. Springt um, wenn man die App an einem neuen Tag wieder öffnet. */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const now = new Date();
      if (state === 'active') setToday((old) => (old.toDateString() === now.toDateString() ? old : now));
    });
    return () => sub.remove();
  }, []);
  return today;
}
