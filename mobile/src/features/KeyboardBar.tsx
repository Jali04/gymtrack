// Leiste über der Zifferntastatur: weiter zum nächsten Feld oder Satz abhaken.
// Bewusst kein InputAccessoryView: React Native verbindet ihn nur mit dem einen
// Feld, das es beim Öffnen der Seite findet. Alle anderen blieben ohne Leiste.
import { StyleSheet } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';

import { clock } from '../core/format';
import { remainingSec } from '../core/rest';
import { t } from '../lib/i18n';
import { useApp } from '../state/store';
import { Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { useNow } from '../ui/useNow';
import { checkSet } from './check-set';
import { inputRegistry } from './input-registry';
import type { ShowMessage } from './Toast';

/** Ohne `onMessage` gibt es nichts abzuhaken, zum Beispiel bei einem gespeicherten Training. */
export function KeyboardBar({ onMessage }: { onMessage?: ShowMessage }) {
  const c = useColors();
  const now = useNow();
  // Sie ersetzt die Pausenleiste, die Zeit soll man trotzdem sehen.
  const rest = useApp((s) => s.rest);
  return (
    <Animated.View entering={SlideInDown.duration(250)} style={[styles.bar, { backgroundColor: c.card, borderTopColor: c.line }]}>
      <Tap onPress={inputRegistry.close} style={styles.button}>
        <Text variant="headline" color="muted">{t('close')}</Text>
      </Tap>
      <Text variant="headline" color="muted" maxFontSizeMultiplier={1.2} style={styles.rest}>
        {onMessage && rest && remainingSec(rest, now) > 0 ? clock(remainingSec(rest, now)) : ''}
      </Text>
      <Tap onPress={inputRegistry.next} style={[styles.button, { backgroundColor: c.field }]}>
        <Text variant="headline">{t('next')}</Text>
      </Tap>
      {onMessage && (
        <Tap onPress={() => inputRegistry.check((entry, index) => checkSet(entry, index, onMessage))} style={[styles.button, { backgroundColor: c.accent }]}>
          <Text variant="headline" color="onAccent">{t('check')}</Text>
        </Tap>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.s, padding: space.s, borderTopWidth: StyleSheet.hairlineWidth },
  rest: { flex: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  button: { minHeight: TOUCH, borderRadius: radius.field, paddingHorizontal: space.l, justifyContent: 'center' },
});
