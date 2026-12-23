import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';

import { Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';

export interface Message {
  id: number;
  text: string;
  action?: { label: string; onPress: () => void };
}

export type ShowMessage = (text: string, action?: Message['action']) => void;

/** Kurze Meldung unter dem Kopf, damit sie den Pausentimer nicht verdeckt. */
export function Toast({ message, onDone }: { message: Message | null; onDone: () => void }) {
  const c = useColors();
  useEffect(() => {
    if (!message) return;
    AccessibilityInfo.announceForAccessibility(message.text);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    // Mit VoiceOver dauert es, bis man den Knopf gefunden hat. Dort bleibt er stehen.
    void AccessibilityInfo.isScreenReaderEnabled().catch(() => false).then((on) => {
      if (!left && !(on && message.action)) timer = setTimeout(onDone, message.action ? 8000 : 2600);
    });
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [message, onDone]);
  if (!message) return null;
  return (
    <Animated.View
      key={message.id}
      entering={FadeInUp.duration(180)}
      exiting={FadeOutUp.duration(180)}
      pointerEvents={message.action ? 'auto' : 'none'}
      style={{
        position: 'absolute', top: space.s, alignSelf: 'center', maxWidth: '90%', zIndex: 10,
        flexDirection: 'row', alignItems: 'center', gap: space.m,
        backgroundColor: c.text, borderRadius: radius.button, paddingHorizontal: space.l, paddingVertical: space.m,
      }}>
      <Text variant="headline" color="bg" style={{ flexShrink: 1 }}>{message.text}</Text>
      {message.action && (
        <Tap
          onPress={() => {
            message.action?.onPress();
            onDone();
          }}
          style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
          <Text variant="headline" color="bg" style={{ textDecorationLine: 'underline' }}>{message.action.label}</Text>
        </Tap>
      )}
    </Animated.View>
  );
}
