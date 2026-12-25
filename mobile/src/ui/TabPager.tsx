// Die fünf Tabs liegen nebeneinander und folgen dem Finger, die Leiste bleibt stehen.
// Das Blättern macht die Scroll-Ansicht von iOS selbst. Die eingebaute Tab-Leiste von iOS zeigt immer nur eine Seite.
import { createStandardRouterNavigator, TabRouter, type NavigatorContentProps } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture, type NativeGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef, useAnimatedScrollHandler, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { TABS, type Tab } from '../core/tabs';
import { useTabMarks } from '../features/tab-marks';
import { TabBar, tabLabel } from './TabBar';
import { useStill } from './useStill';

const Pager = createContext<NativeGesture | undefined>(undefined);
/** Für seitliche Gesten auf einer Seite, zum Beispiel in Kurven: Mit `block` behalten sie den Finger. */
export const usePagerGesture = () => useContext(Pager);

type Events = { tabPress: { data: undefined; canPreventDefault: true } };
interface Actions {
  preload: (name: string) => void;
  show: (name: string) => void;
}

function Content({ state, descriptors, emitter, preload, show }: NavigatorContentProps<object, Events, object, Actions>) {
  const { width } = useWindowDimensions();
  const scroll = useAnimatedRef<Animated.ScrollView>();
  const native = useNativeGesture({});
  const current = state.routes[state.index].name as Tab;
  const index = TABS.indexOf(current);
  const still = useStill();
  const marks = useTabMarks();
  /** Hier steht die Scroll-Ansicht, oder hier wird sie nach dem Ausrollen stehen. */
  const at = useRef({ page: 0, width });
  /** Der Tab im Router, auch für Ereignisse, die noch aus dem Bild davor kommen. */
  const shown = useRef(index);
  /** Ziel eines Sprungs über die Leiste. Bis er angekommen ist, zählt kein älteres Ausrollen mehr. */
  const goal = useRef<number | null>(null);
  const offset = useSharedValue(index * width);
  const [start] = useState({ x: index * width, y: 0 });
  /** Stelle der Markierung in der Leiste, von 0 bis 4 */
  const mark = useSharedValue(index);
  const swiping = useSharedValue(false);

  // Noch nie geöffnete Tabs fehlen im Zustand des Routers. Sie sollen bereitstehen, bevor man zu ihnen wischt.
  const waiting = TABS.filter((tab) => !state.routes.some((r) => r.name === tab)).join();
  useEffect(() => {
    for (const tab of waiting.split(',')) if (tab) preload(tab);
  }, [waiting, preload]);

  // Über die Leiste oder einen Link gewechselt: gleich dort sein, wie bei iOS üblich.
  const jump = useCallback((page: number) => {
    at.current = { page, width };
    // Bricht auch ein Ausrollen ab.
    swiping.value = false;
    mark.value = still ? page : withTiming(page, { duration: 200 });
    if (goal.current === null && Math.abs(offset.value - page * width) < 1) return;
    goal.current = page;
    scroll.current?.scrollTo({ x: page * width, animated: false });
  }, [width, still, scroll, mark, swiping, offset]);
  useLayoutEffect(() => {
    shown.current = index;
    if (at.current.page !== index || at.current.width !== width) jump(index);
  }, [index, width, jump]);

  const settle = (page: number) => {
    if (goal.current !== null && goal.current !== page) return;
    goal.current = null;
    at.current = { page, width };
    // Nach dem Wischen steht die Markierung schon dort. VoiceOver blättert aber ohne Finger auf der Seite.
    mark.value = still ? page : withTiming(page, { duration: 200 });
    if (page === shown.current) return;
    shown.current = page;
    show(TABS[page]);
    AccessibilityInfo.announceForAccessibility(tabLabel(TABS[page]));
  };
  const release = () => {
    goal.current = null;
  };
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      swiping.value = true;
      scheduleOnRN(release);
    },
    onScroll: (e) => {
      offset.value = e.contentOffset.x;
      if (swiping.value) mark.value = Math.min(TABS.length - 1, Math.max(0, e.contentOffset.x / width));
    },
    onEndDrag: (e) => {
      // Genau auf einer Seite losgelassen: Dann folgt kein Ausrollen.
      const page = Math.round(e.contentOffset.x / width);
      if (Math.abs(e.contentOffset.x - page * width) < 1) {
        swiping.value = false;
        scheduleOnRN(settle, page);
      }
    },
    onMomentumEnd: (e) => {
      swiping.value = false;
      scheduleOnRN(settle, Math.round(e.contentOffset.x / width));
    },
  });

  return (
    <View style={{ flex: 1 }}>
      <Pager value={native}>
        <GestureDetector gesture={native}>
          <Animated.ScrollView
            ref={scroll}
            horizontal
            pagingEnabled
            bounces={false}
            contentOffset={start}
            overScrollMode="never"
            directionalLockEnabled
            // Der Tipp auf die Uhrzeit gehört der Liste der Seite.
            scrollsToTop={false}
            contentInsetAdjustmentBehavior="never"
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={onScroll}>
            {TABS.map((tab) => {
              const route = state.routes.find((r) => r.name === tab);
              const on = tab === current;
              return (
                <View key={tab} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} aria-hidden={!on} style={[styles.page, { width }]}>
                  {route && descriptors[route.key]?.render()}
                </View>
              );
            })}
          </Animated.ScrollView>
        </GestureDetector>
      </Pager>
      <TabBar
        mark={mark}
        swiping={swiping}
        current={current}
        marks={marks}
        onPress={(tab) => {
          // Noch einmal auf denselben Tab geht an den Anfang der Seite.
          emitter.emit({ type: 'tabPress', canPreventDefault: true, target: state.routes.find((r) => r.name === tab)?.key });
          if (tab !== current) show(tab);
          // Gerade weggewischt und noch nicht angekommen: zurück
          else jump(index);
        }}
      />
    </View>
  );
}

export const TabPager = createStandardRouterNavigator(Content, TabRouter, {
  createProps: ({ dispatch, dispatchSync }) => ({
    preload: (name) => dispatch(CommonActions.preload(name)),
    show: (name) => dispatchSync(CommonActions.navigate(name)),
  }),
});

const styles = StyleSheet.create({ page: { height: '100%', overflow: 'hidden' } });
