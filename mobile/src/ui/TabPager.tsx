// Die fünf Tabs liegen nebeneinander und folgen dem Finger, die Leiste bleibt stehen.
// Das Blättern macht die Scroll-Ansicht von iOS selbst. Die eingebaute Tab-Leiste von iOS zeigt immer nur eine Seite.
import { createStandardRouterNavigator, TabRouter, type NavigatorContentProps } from 'expo-router';
import { CommonActions } from 'expo-router/react-navigation';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, useNativeGesture, type NativeGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedRef, useAnimatedScrollHandler, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { TABS, type Tab } from '../core/tabs';
import { TabBar } from './TabBar';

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
  /** Hier steht die Scroll-Ansicht. */
  const at = useRef({ page: 0, width });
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
  useLayoutEffect(() => {
    if (at.current.page === index && at.current.width === width) return;
    at.current = { page: index, width };
    // Ein Tipp auf die Leiste kann das Ausrollen abbrechen. Dann kommt kein Ende mehr.
    swiping.value = false;
    scroll.current?.scrollTo({ x: index * width, animated: false });
    mark.value = withTiming(index, { duration: 200 });
  }, [index, width, scroll, mark, swiping]);

  const settle = (page: number) => {
    at.current = { page, width };
    if (page !== index) show(TABS[page]);
  };
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => {
      swiping.value = true;
    },
    onScroll: (e) => {
      if (swiping.value) mark.value = Math.min(TABS.length - 1, Math.max(0, e.contentOffset.x / width));
    },
    onEndDrag: (e) => {
      // Genau auf einer Seite losgelassen: Dann folgt kein Ausrollen.
      const page = Math.round(e.contentOffset.x / width);
      if (Math.abs(e.contentOffset.x - page * width) < 1) scheduleOnRN(settle, page);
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
        current={current}
        onPress={(tab) => {
          // Noch einmal auf denselben Tab geht an den Anfang der Seite.
          emitter.emit({ type: 'tabPress', canPreventDefault: true, target: state.routes.find((r) => r.name === tab)?.key });
          if (tab !== current) show(tab);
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
