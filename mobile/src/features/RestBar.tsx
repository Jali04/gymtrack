// Laufende Pause als feste Leiste unten im Training.
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clock } from '../core/format';
import { remainingSec, type RestTimer } from '../core/rest';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { useApp, workoutActions } from '../state/store';
import { Icon, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { useNow } from '../ui/useNow';

export function RestBar() {
  const rest = useApp((s) => s.rest);
  return rest ? <Running rest={rest} /> : null;
}

/** Vibration und Ansage am Ende der Pause, auch wenn gerade die Tastatur statt der Leiste zu sehen ist. */
export function RestSignal() {
  const rest = useApp((s) => s.rest);
  return rest ? <Countdown rest={rest} /> : null;
}

function Countdown({ rest }: { rest: RestTimer }) {
  const left = remainingSec(rest, useNow());
  const lastTick = useRef<number | null>(null);

  useEffect(() => {
    if (left === lastTick.current) return;
    lastTick.current = left;
    if (left > 0 && left <= 3) haptic.tap();
    if (left > 0) return;
    // Lief die Pause ab, während die App zu war, gibt es hier nichts mehr zu melden.
    if (Date.now() - rest.endAt < 2000) {
      haptic.success();
      AccessibilityInfo.announceForAccessibility(t('restOver'));
    }
    workoutActions.endRest();
  }, [left, rest.endAt]);
  return null;
}

function Running({ rest }: { rest: RestTimer }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const now = useNow();
  const left = remainingSec(rest, now);
  const progress = Math.min(1, Math.max(0, (rest.endAt - now) / 1000 / rest.totalSec));
  return (
    <View style={[styles.bar, { backgroundColor: c.card, borderTopColor: c.line, paddingBottom: Math.max(insets.bottom, space.m) }]}>
      <View style={[styles.track, { backgroundColor: c.field }]}>
        <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: c.accent }} />
      </View>
      <View style={styles.row}>
        <Tap onPress={() => workoutActions.shiftRest(-15)} accessibilityLabel={t('minus15')} style={[styles.step, { backgroundColor: c.field }]}>
          <Text variant="headline">−15</Text>
        </Tap>
        <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityRole="timer" accessibilityLabel={`${t('pause')} ${clock(left)}`}>
          <Text variant="label" color="muted">{t('pause')}</Text>
          <Text variant="hero" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={{ fontVariant: ['tabular-nums'] }}>{clock(left)}</Text>
        </View>
        <Tap onPress={() => workoutActions.shiftRest(15)} accessibilityLabel={t('plus15')} style={[styles.step, { backgroundColor: c.field }]}>
          <Text variant="headline">+15</Text>
        </Tap>
        <Tap onPress={workoutActions.skipRest} accessibilityLabel={t('skip')} style={[styles.step, { backgroundColor: c.accent }]}>
          <Icon name="forward.end.fill" color="onAccent" />
        </Tap>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.l, paddingTop: space.m, gap: space.m },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  step: {
    minWidth: 52, height: TOUCH + 4, borderRadius: radius.field, borderCurve: 'continuous',
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s,
  },
});
