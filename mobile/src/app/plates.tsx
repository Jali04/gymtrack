// Scheiben je Seite für alle Gewichte der Übung, ohne etwas eintippen zu müssen.
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { machineOf } from '../core/exercises';
import { numberText, weightIn } from '../core/format';
import { ALL_PLATES, BARS, equipment, platesPerSide } from '../core/loading';
import { parseAmount } from '../core/supplements';
import { ghostSet, lastTime } from '../core/workout';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { barKey, barOf, fullLibrary, getState, langOf, MACHINE_KEY, unitOf, updatePrefs, useApp } from '../state/store';
import { Chip, Chips } from '../ui/Chip';
import { Button, Group, Tap, Text } from '../ui/kit';
import { NumberRow } from '../ui/NumberRow';
import { radius, space, TOUCH, useColors } from '../ui/theme';

/** So schwer ist keine Stange, in kg und in lbs. */
const MAX_BAR = 100;
const MIN_BAR = 2;
/** Der Schlitten einer Beinpresse kann schwerer sein. */
const MAX_MACHINE = { kg: 300, lbs: 600 };

export default function PlatesScreen() {
  const c = useColors();
  const index = Number(useLocalSearchParams<{ index: string }>().index);
  const workout = useApp((s) => s.current);
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const entry = workout?.exercises[index];
  const bar = useApp((s) => (entry ? barOf(s, entry) : 0));
  const insets = useSafeAreaInsets();
  const prefs = useApp((s) => s.prefs);
  const [changing, setChanging] = useState(false);
  const [ownBar, setOwnBar] = useState('');
  const [wrong, setWrong] = useState(false);
  // Erst beim Verlassen des Felds: Auf dem Weg zu 17,5 steht dort 1 und 17. Das gilt auch, wenn man das Blatt gleich zuzieht.
  const commit = useRef(() => {});
  useEffect(() => () => commit.current(), []);
  if (!workout || !entry) return null;

  const own = equipment(library.profile.settings, unit);
  const plates = prefs.plates?.[unit] ?? own.plates;

  const machine = !!machineOf(library, entry.exId);
  const max = machine ? MAX_MACHINE[unit] : MAX_BAR;
  const setBar = (value: number) => {
    const state = getState();
    updatePrefs({ bars: { ...state.prefs.bars, [barKey(state, entry)]: value } });
  };
  const togglePlate = (value: number) =>
    updatePrefs({ plates: { ...getState().prefs.plates, [unit]: plates.includes(value) ? plates.filter((x) => x !== value) : [...plates, value].sort((a, b) => b - a) } });
  commit.current = () => {
    if (!ownBar.trim()) return setWrong(false);
    const weight = parseAmount(ownBar, lang, max);
    const valid = !!weight && weight >= MIN_BAR;
    setWrong(!valid);
    if (!valid) return AccessibilityInfo.announceForAccessibility(t('ownBarInvalid', { max }));
    setBar(weight);
    setOwnBar('');
  };
  const used = Object.entries(prefs.bars ?? {}).flatMap(([key, value]) => (key.startsWith(`${unit}:`) && !key.startsWith(`${unit}:${MACHINE_KEY}`) ? [value] : []));
  const bars = [...new Set(machine ? [0, bar] : [...BARS[unit], own.bar, bar, ...used])].sort((a, b) => b - a);
  const last = lastTime(library, workout, entry);
  const weights = [...new Set(entry.sets.map((s, k) => Number(s.weight ?? ghostSet(entry, k, last)?.weight) || 0))]
    .filter((kg) => kg > 0)
    .map((kg) => weightIn(kg, unit))
    .sort((a, b) => a - b);
  const text = (n: number) => numberText(n, lang);

  const side = (weight: number) => {
    const result = platesPerSide(weight, bar, plates);
    if (!result) return t(machine ? 'belowMachine' : 'belowBar');
    const missing = result.missing ? ` (${t('platesMissing', { weight: `${text(result.missing)} ${unit}` })})` : '';
    return (result.plates.map(text).join(' + ') || t(machine ? 'machineOnly' : 'barOnly')) + missing;
  };

  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.l, gap: space.l }}>
      <View style={styles.bars}>
        <Text variant="headline" style={{ flexGrow: 1 }}>{t(machine ? 'machineWeight' : 'bar')}</Text>
        {bars.map((value) => (
          <Tap
            key={value}
            onPress={() => {
              haptic.tap();
              setOwnBar('');
              setBar(value);
            }}
            accessibilityLabel={`${t(machine ? 'machineWeight' : 'bar')} ${text(value)} ${unit}`}
            accessibilityState={{ selected: value === bar }}
            style={[styles.bar, { backgroundColor: value === bar ? c.accent : c.field }]}>
            <Text variant="headline" color={value === bar ? 'onAccent' : 'text'}>{text(value)}</Text>
          </Tap>
        ))}
      </View>
      {changing && (
        <View style={{ gap: space.s }}>
          <Group><NumberRow first title={t(machine ? 'machineOther' : 'ownBar')} spoken={t(machine ? 'machineWeight' : 'ownBar')} unit={unit} value={ownBar} onChange={setOwnBar} onBlur={() => commit.current()} /></Group>
          <Text variant="small" color={wrong ? 'danger' : 'muted'}>{wrong ? t('ownBarInvalid', { max }) : t( machine ? 'machineWeightHint' : 'ownBarHint')}</Text>
        </View>
      )}
      {weights.length > 0 ? (
        <View>
          <Text variant="label" color="muted" style={{ textAlign: 'right' }}>{t('platesSide')}</Text>
          {weights.map((weight) => (
            <View key={weight} accessible style={[styles.row, { borderBottomColor: c.line }]}>
              <Text variant="headline">{text(weight)} {unit}</Text>
              <Text style={{ flex: 1, textAlign: 'right' }}>{side(weight)}</Text>
            </View>
          ))}
          {machine && <Text variant="small" color="muted" style={{ marginTop: space.s }}>{t('platesBothSides')}</Text>}
        </View>
      ) : <Text color="muted">{t('platesNone')}</Text>}
      {changing ? (
          <View style={{ gap: space.m }}>
            <Text variant="headline">{t('ownPlates')}</Text>
            <Chips>
              {[...new Set([...ALL_PLATES[unit], ...plates])].sort((a, b) => b - a).map((value) => (
                <Chip key={value} label={text(value)} spoken={`${text(value)} ${unit}`} on={plates.includes(value)} mark="✓" onPress={() => togglePlate(value)} />
              ))}
            </Chips>
          </View>
      ) : <Button label={t(machine ? 'changePlatesMachine' : 'changePlates')} kind="plain" onPress={() => setChanging(true)} />}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  bar: { minWidth: 56, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.l, borderBottomWidth: StyleSheet.hairlineWidth },
});
