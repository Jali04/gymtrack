// Scheiben je Seite für alle Gewichte der Übung, ohne etwas eintippen zu müssen.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { numberText, weightIn } from '../core/format';
import { ALL_PLATES, BARS, platesPerSide } from '../core/loading';
import { parseAmount } from '../core/supplements';
import { ghostSet, lastTime } from '../core/workout';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { barKey, barOf, fullLibrary, getState, langOf, platesOf, unitOf, updatePrefs, useApp } from '../state/store';
import { Chip, Chips } from '../ui/Chip';
import { Button, Group, Tap, Text } from '../ui/kit';
import { NumberRow } from '../ui/NumberRow';
import { radius, space, TOUCH, useColors } from '../ui/theme';

/** So schwer ist keine Stange, in kg und in lbs. */
const MAX_BAR = 100;

export default function PlatesScreen() {
  const c = useColors();
  const index = Number(useLocalSearchParams<{ index: string }>().index);
  const workout = useApp((s) => s.current);
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const entry = workout?.exercises[index];
  const bar = useApp((s) => (entry ? barOf(s, entry) : 0));
  const plates = useApp(platesOf);
  const [changing, setChanging] = useState(false);
  const [ownBar, setOwnBar] = useState('');
  if (!workout || !entry) return null;

  const setBar = (value: number) => {
    const state = getState();
    updatePrefs({ bars: { ...state.prefs.bars, [barKey(state, entry)]: value } });
  };
  const togglePlate = (value: number) =>
    updatePrefs({ plates: { ...getState().prefs.plates, [unit]: plates.includes(value) ? plates.filter((x) => x !== value) : [...plates, value].sort((a, b) => b - a) } });
  const bars = [...new Set([...BARS[unit], bar])].sort((a, b) => b - a);
  const last = lastTime(library, workout, entry);
  const weights = [...new Set(entry.sets.map((s, k) => Number(s.weight ?? ghostSet(entry.sets, k, last)?.weight) || 0))]
    .filter((kg) => kg > 0)
    .map((kg) => weightIn(kg, unit))
    .sort((a, b) => a - b);
  const text = (n: number) => numberText(n, lang);

  const side = (weight: number) => {
    const result = platesPerSide(weight, bar, plates);
    if (!result) return t('belowBar');
    const missing = result.missing ? ` (${t('platesMissing', { weight: `${text(result.missing)} ${unit}` })})` : '';
    return (result.plates.map(text).join(' + ') || t('barOnly')) + missing;
  };

  return (
    <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <View style={styles.bars}>
        <Text variant="headline" style={{ flexGrow: 1 }}>{t('bar')}</Text>
        {bars.map((value) => (
          <Tap
            key={value}
            onPress={() => {
              haptic.tap();
              setOwnBar('');
              setBar(value);
            }}
            accessibilityLabel={`${t('bar')} ${text(value)} ${unit}`}
            accessibilityState={{ selected: value === bar }}
            style={[styles.bar, { backgroundColor: value === bar ? c.accent : c.field }]}>
            <Text variant="headline" color={value === bar ? 'onAccent' : 'text'}>{text(value)}</Text>
          </Tap>
        ))}
      </View>
      {weights.length > 0 ? (
        <View>
          <Text variant="label" color="muted" style={{ textAlign: 'right' }}>{t('platesSide')}</Text>
          {weights.map((weight) => (
            <View key={weight} accessible style={[styles.row, { borderBottomColor: c.line }]}>
              <Text variant="headline">{text(weight)} {unit}</Text>
              <Text style={{ flex: 1, textAlign: 'right' }}>{side(weight)}</Text>
            </View>
          ))}
        </View>
      ) : <Text color="muted">{t('platesNone')}</Text>}
      {changing ? (
        <>
          <View style={{ gap: space.m }}>
            <Text variant="headline">{t('ownPlates')}</Text>
            <Chips>
              {[...new Set([...ALL_PLATES[unit], ...plates])].sort((a, b) => b - a).map((value) => (
                <Chip key={value} label={text(value)} spoken={`${text(value)} ${unit}`} on={plates.includes(value)} mark="✓" onPress={() => togglePlate(value)} />
              ))}
            </Chips>
          </View>
          <Group>
            <NumberRow
              first
              title={t('ownBar')}
              unit={unit}
              value={ownBar}
              onChange={(value) => {
                setOwnBar(value);
                const weight = parseAmount(value, lang, MAX_BAR);
                if (weight) setBar(weight);
              }}
            />
          </Group>
        </>
      ) : <Button label={t('changePlates')} kind="plain" onPress={() => setChanging(true)} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  bar: { minWidth: 56, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
});
