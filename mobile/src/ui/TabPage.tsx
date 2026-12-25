// Seitlich wischen wechselt den Tab. Die Tab-Leiste bleibt die echte von iOS, deshalb bewegt sich nur der Inhalt.
import { router, useIsFocused, useNavigation } from 'expo-router';
import { useEffect, type PropsWithChildren } from 'react';
import { useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { TABS, tabAfterSwipe, type Tab } from '../core/tabs';
import { useStill } from './useStill';

const HREF = { index: '/', nutrition: '/nutrition', history: '/history', progress: '/progress', settings: '/settings' } as const;

/** Wo jede Seite gerade beginnt: 1 rechts, -1 links, 0 an ihrem Platz. Steht schon fest, bevor sie erscheint. */
const enters = new Map<Tab, SharedValue<number>>();
let arriving: { tab: Tab; from: number } | null = null;

export function TabPage({ tab, children }: PropsWithChildren<{ tab: Tab }>) {
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  const navigation = useNavigation();
  const still = useStill();
  const moved = useSharedValue(0);
  const enter = useSharedValue(arriving?.tab === tab ? arriving.from : 0);
  const index = TABS.indexOf(tab);
  const last = TABS.length - 1;

  useEffect(() => {
    enters.set(tab, enter);
    return () => {
      enters.delete(tab);
    };
  }, [tab, enter]);
  useEffect(() => {
    if (!focused) {
      // iOS zeigt die alte Seite noch einen Moment. Erst danach geht sie unbemerkt an ihren Platz zurück.
      moved.value = withDelay(400, withTiming(0, { duration: 0, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never);
      return;
    }
    moved.value = 0;
    arriving = null;
    enter.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) });
  }, [focused, enter, moved]);

  const release = (distance: number, velocity: number) => {
    // Ein zweiter, schneller Wisch kann noch die alte Seite treffen. Der Wechsel läuft dann schon.
    if (!navigation.isFocused()) return;
    const next = tabAfterSwipe(tab, distance, velocity, width);
    if (!next) {
      moved.value = withTiming(0, { duration: 180 });
      return;
    }
    const from = distance < 0 ? 1 : -1;
    if (!still) {
      arriving = { tab: next, from };
      const other = enters.get(next);
      if (other) other.value = from;
    }
    router.navigate(HREF[next]);
  };
  const pan = usePanGesture({
    enabled: focused,
    // Klar seitlich, sonst ist es Scrollen. Kurven zum Entlangfahren reagieren früher und behalten den Finger.
    activeOffsetX: [-20, 20],
    failOffsetY: [-14, 14],
    maxPointers: 1,
    onUpdate: (e) => {
      'worklet';
      const end = e.translationX > 0 ? index === 0 : index === last;
      moved.value = e.translationX * (end ? 0.12 : 0.5);
    },
    onDeactivate: (e) => {
      'worklet';
      scheduleOnRN(release, e.canceled ? 0 : e.translationX, e.canceled ? 0 : e.velocityX);
    },
  });
  const animated = useAnimatedStyle(() => ({
    opacity: 1 - Math.abs(enter.value) * 0.8,
    transform: [{ translateX: moved.value + enter.value * width * 0.3 }],
  }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View collapsable={false} style={[{ flex: 1 }, animated]}>{children}</Animated.View>
    </GestureDetector>
  );
}
