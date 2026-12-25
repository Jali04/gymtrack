import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/** „Bewegung reduzieren“, auch wenn es erst umgestellt wird, während die App läuft. Reanimated merkt sich nur den Stand beim Start. */
export function useStill() {
  const [still, setStill] = useState(useReducedMotion());
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);
  return still;
}
