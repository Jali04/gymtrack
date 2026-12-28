import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';

import { haptic } from '../lib/haptics';
import { Text } from './kit';
import { space, useColors } from './theme';

/** Ein Balken je Tag, von null an. Antippen und Entlangfahren wie bei LineChart. */
export function BarChart({ values, selected, onSelect, height = 160, label, valueLabel, from, to }: {
  /** null = keine Angabe */
  values: (number | null)[]; selected: number | null; onSelect: (index: number | null) => void; height?: number;
  label: string; valueLabel: string; from: string; to: string;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const top = Math.max(1, ...values.map((v) => v ?? 0));
  const at = (x: number) => (width ? Math.max(0, Math.min(values.length - 1, Math.floor((x / width) * values.length))) : null);
  const choose = (index: number | null) => {
    if (index === selected) return;
    haptic.tap();
    onSelect(index);
  };
  const pan = usePanGesture({ runOnJS: true, activeOffsetX: [-8, 8], failOffsetY: [-10, 10], onUpdate: (e) => choose(at(e.x)) });
  const tap = useTapGesture({ runOnJS: true, onActivate: (e) => choose(at(e.x) === selected ? null : at(e.x)) });
  const gesture = useExclusiveGestures(pan, tap);
  const gap = values.length > 40 ? 1 : values.length > 10 ? 3 : space.s;
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: valueLabel }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        const last = values.length - 1;
        onSelect(Math.max(0, Math.min(last, (selected ?? last) + (nativeEvent.actionName === 'increment' ? 1 : -1))));
      }}>
      <GestureDetector gesture={gesture}>
        <View
          collapsable={false}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ height, flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line }}>
          {values.map((v, i) => (
            <View key={i} pointerEvents="none" style={{ flex: 1, height: '100%', justifyContent: 'flex-end', paddingHorizontal: gap / 2 }}>
              <View style={{
                // Ein Tag mit wenigen Schritten bleibt sichtbar, einer ohne Angabe bleibt leer.
                height: v ? Math.max(3, (v / top) * height) : 0, borderTopLeftRadius: 4, borderTopRightRadius: 4,
                backgroundColor: c.accentText, opacity: selected == null || selected === i ? 1 : 0.35,
              }} />
            </View>
          ))}
        </View>
      </GestureDetector>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: space.xs }}>
        <Text variant="small" color="muted">{from}</Text>
        <Text variant="small" color="muted">{to}</Text>
      </View>
    </View>
  );
}
