import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedReaction, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { TABS, type Tab } from '../core/tabs';
import { t } from '../lib/i18n';
import { Icon, Tap, Text, type IconName } from './kit';
import { space, useColors } from './theme';

const ITEMS = {
  index: { icon: 'dumbbell.fill', label: 'tabTraining' },
  nutrition: { icon: 'fork.knife', label: 'tabNutrition' },
  history: { icon: 'clock.arrow.circlepath', label: 'tabHistory' },
  progress: { icon: 'chart.line.uptrend.xyaxis', label: 'tabProgress' },
  settings: { icon: 'gearshape.fill', label: 'tabSettings' },
} as const satisfies Record<Tab, { icon: IconName; label: string }>;

export const tabLabel = (tab: Tab) => t(ITEMS[tab].label);

const HEIGHT = 62;
const PAD = 4;
// Glas gibt es ab iOS 26. Getönt, damit die Schrift auch über hellen Knöpfen lesbar bleibt. Darunter ist die Leiste eine normale Fläche.
const GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** Schwebende Leiste. Die Markierung wandert beim Wischen mit. */
export function TabBar({ mark, swiping, current, onPress }: { mark: SharedValue<number>; swiping: SharedValue<boolean>; current: Tab; onPress: (tab: Tab) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const item = (width - 2 * space.l - 2 * PAD) / TABS.length;
  // Beim Wischen wechselt die Farbe schon ab der Hälfte des Weges, nicht erst wenn die Seite steht.
  const [near, setNear] = useState(-1);
  const lit = near < 0 ? TABS.indexOf(current) : near;
  useAnimatedReaction(() => (swiping.value ? Math.round(mark.value) : -1), (now, before) => {
    if (now !== before) scheduleOnRN(setNear, now);
  });
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: mark.value * item }] }));
  return (
    // „tabbar“ macht iOS zu „Tab, 1 von 5“, „tablist“ kennt nur Android.
    <View accessibilityRole={Platform.OS === 'ios' ? 'tabbar' : 'tablist'} style={[styles.bar, { bottom: Math.max(insets.bottom - 12, space.m) }]}>
      {GLASS
        ? <GlassView tintColor={`${c.card}99`} style={[StyleSheet.absoluteFill, styles.round]} />
        : <View style={[StyleSheet.absoluteFill, styles.round, { backgroundColor: c.card, borderWidth: 1, borderColor: c.line }]} />}
      <Animated.View style={[styles.mark, { width: item, backgroundColor: c.accentSoft }, moving]} />
      {TABS.map((tab, i) => {
        const color = lit === i ? 'accentText' : 'text';
        const label = tabLabel(tab);
        return (
          <Tap
            key={tab}
            onPress={() => onPress(tab)}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: tab === current }}
            accessibilityShowsLargeContentViewer
            accessibilityLargeContentTitle={label}
            style={styles.item}>
            <Icon name={ITEMS[tab].icon} size={24} color={color} />
            <Text variant="small" color={color} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1} style={styles.label}>{label}</Text>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: space.l, right: space.l, height: HEIGHT, padding: PAD, flexDirection: 'row' },
  round: { borderRadius: HEIGHT / 2, borderCurve: 'continuous' },
  mark: { position: 'absolute', left: PAD, top: PAD, bottom: PAD, borderRadius: HEIGHT / 2, borderCurve: 'continuous' },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 10, lineHeight: 13, fontWeight: '600', paddingHorizontal: 2 },
});
