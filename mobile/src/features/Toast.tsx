import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { Text } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

export interface Message {
  id: number;
  text: string;
}

/** Kurze Meldung unter dem Kopf, damit sie den Pausentimer nicht verdeckt. */
export function Toast({ message, onDone }: { message: Message | null; onDone: () => void }) {
  const c = useColors();
  useEffect(() => {
    if (!message) return;
    AccessibilityInfo.announceForAccessibility(message.text);
    const timer = setTimeout(onDone, 2600);
    return () => clearTimeout(timer);
  }, [message, onDone]);
  if (!message) return null;
  return (
    <Animated.View
      key={message.id}
      entering={FadeInUp.duration(180)}
      exiting={FadeOutUp.duration(180)}
      pointerEvents="none"
      style={{
        position: 'absolute', top: space.s, alignSelf: 'center', maxWidth: '90%', zIndex: 10,
        backgroundColor: c.text, borderRadius: radius.button, paddingHorizontal: space.l, paddingVertical: space.m,
      }}>
      <Text variant="headline" color="bg">{message.text}</Text>
    </Animated.View>
  );
}
