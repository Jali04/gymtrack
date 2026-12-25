import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOutDown, FadeOutUp } from 'react-native-reanimated';

import { Icon, Tap, Text } from '../ui/kit';
import { Pop } from '../ui/motion';
import { radius, RECORD, space, TOUCH, useColors } from '../ui/theme';

export interface Message {
  id: number;
  text: string;
  action?: { label: string; onPress: () => void };
  /** Neuer Rekord: goldene Fläche mit Pokal */
  record?: boolean;
}

export type ShowMessage = (text: string, action?: Message['action'], record?: boolean) => void;

/** Kurze Meldung unter dem Kopf, damit sie den Pausentimer nicht verdeckt. Mit `bottom` unten, wo oben etwas zu tippen ist. */
export function Toast({ message, onDone, bottom }: { message: Message | null; onDone: () => void; bottom?: number }) {
  const c = useColors();
  useEffect(() => {
    if (!message) return;
    AccessibilityInfo.announceForAccessibility(message.text);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    // Längere Texte brauchen länger. Mit VoiceOver dauert es, bis man den Knopf gefunden hat. Dort bleibt er stehen.
    void AccessibilityInfo.isScreenReaderEnabled().catch(() => false).then((on) => {
      if (!left && !(on && message.action)) timer = setTimeout(onDone, message.action ? 8000 : Math.max(2600, message.text.length * 55));
    });
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [message, onDone]);
  if (!message) return null;
  const color = message.record ? 'onAccent' : 'bg';
  return (
    <Animated.View
      key={message.id}
      entering={(bottom == null ? FadeInUp : FadeInDown).duration(180)}
      exiting={(bottom == null ? FadeOutUp : FadeOutDown).duration(180)}
      pointerEvents={message.action ? 'auto' : 'none'}
      style={{
        position: 'absolute', ...(bottom == null ? { top: space.s } : { bottom }), alignSelf: 'center', maxWidth: '90%', zIndex: 10,
        flexDirection: 'row', alignItems: 'center', gap: space.m,
        backgroundColor: message.record ? RECORD : c.text, borderRadius: radius.button, paddingHorizontal: space.l, paddingVertical: space.m,
      }}>
      {message.record && <Pop on atStart><Icon name="trophy.fill" size={20} color={color} /></Pop>}
      <Text variant="headline" color={color} style={{ flexShrink: 1 }}>{message.text}</Text>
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
