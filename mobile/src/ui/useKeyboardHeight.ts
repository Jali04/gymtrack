import { useEffect, useState } from 'react';
import { Dimensions, Keyboard, Platform } from 'react-native';

/**
 * Höhe der iPhone-Tastatur, null wenn sie zu ist. Mit angeschlossener Tastatur
 * ist sie offen, aber 0 hoch. Android passt das Fenster selbst an.
 */
export function useKeyboardHeight(): number | null {
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const subscriptions = [
      Keyboard.addListener('keyboardWillShow', (e) => {
        // Die Leiste fährt so gemeinsam mit der Tastatur hoch.
        Keyboard.scheduleLayoutAnimation(e);
        setHeight(Math.max(0, Dimensions.get('screen').height - e.endCoordinates.screenY));
      }),
      Keyboard.addListener('keyboardWillHide', (e) => {
        Keyboard.scheduleLayoutAnimation(e);
        setHeight(null);
      }),
    ];
    return () => subscriptions.forEach((s) => s.remove());
  }, []);
  return height;
}
