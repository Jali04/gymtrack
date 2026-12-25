import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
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

const HEIGHT = 62;
const PAD = 4;
// Glas gibt es ab iOS 26. Darunter ist die Leiste eine normale Fläche.
const GLASS = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** Schwebende Leiste. Die Markierung wandert beim Wischen mit. */
export function TabBar({ mark, current, onPress }: { mark: SharedValue<number>; current: Tab; onPress: (tab: Tab) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const item = (width - 2 * space.l - 2 * PAD) / TABS.length;
  // Farbe schon ab der Hälfte des Weges, nicht erst wenn die Seite steht.
  const [near, setNear] = useState(TABS.indexOf(current));
  useAnimatedReaction(() => Math.round(mark.value), (now, before) => {
    if (now !== before) scheduleOnRN(setNear, now);
  });
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: mark.value * item }] }));
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { bottom: Math.max(insets.bottom - 12, space.m) }]}>
      {GLASS
        ? <GlassView style={[StyleSheet.absoluteFill, styles.round]} />
        : <View style={[StyleSheet.absoluteFill, styles.round, { backgroundColor: c.card, borderWidth: 1, borderColor: c.line }]} />}
      <Animated.View style={[styles.mark, { width: item, backgroundColor: c.text }, moving]} />
      {TABS.map((tab, i) => {
        const color = near === i ? 'accentText' : 'text';
        const label = t(ITEMS[tab].label);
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
  mark: { position: 'absolute', left: PAD, top: PAD, bottom: PAD, borderRadius: HEIGHT / 2, borderCurve: 'continuous', opacity: 0.12 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  label: { fontSize: 10, lineHeight: 13, fontWeight: '600', paddingHorizontal: 2 },
});
