import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { clock } from '../core/format';
import { clampRest, REST_MAX, REST_MIN } from '../core/rest';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { fullLibrary, hasRest, ownRestSecOf, restSecFor, updatePrefs, useApp, workoutActions } from '../state/store';
import { Chip, Chips } from '../ui/Chip';
import { Button, Tap, Text } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

/** Nur Abkürzungen, einstellen lässt sich jede Zeit. */
const QUICK = [60, 90, 120, 180];
const parts = (sec: number) => ({ min: String(Math.floor(sec / 60)), sec: String(sec % 60).padStart(2, '0') });

/** Pausenlänge, auf die Sekunde genau. Mit `index` für eine Übung im Training, sonst für alle. */
export default function RestScreen() {
  const c = useColors();
  const params = useLocalSearchParams<{ index?: string }>();
  const index = params.index == null ? null : Number(params.index);
  const library = useApp(fullLibrary);
  const workout = useApp((s) => s.current);
  const entry = index == null ? undefined : workout?.exercises[index];
  const own = useApp((s) => (index == null ? ownRestSecOf(s) : entry?.restSec ?? null));
  // So lang wäre sie ohne eigene Zeit. In den Einstellungen hängt das von der Übung ab.
  const usual = useApp((s) => (entry ? restSecFor(s, { ...entry, restSec: undefined }) : null));
  const off = !!entry && !!workout && !hasRest(library, workout, { ...entry, restSec: undefined });
  const running = useApp((s) => !!s.rest);
  const shown = own ?? usual ?? 120;
  // Beim Tippen zählt der eigene Text, auch wenn er noch keine gültige Zeit ist.
  const [typed, setTyped] = useState<{ min: string; sec: string } | null>(null);
  const text = typed ?? parts(shown);
  const total = Number(text.min) * 60 + Number(text.sec);
  const valid = total >= REST_MIN && total <= REST_MAX;

  const save = (sec: number | null) => {
    if (index == null) updatePrefs({ restSec: sec });
    else workoutActions.setRest(index, sec);
  };
  const choose = (sec: number | null) => {
    setTyped(null);
    save(sec);
  };
  const type = (patch: Partial<typeof text>) => {
    const next = { ...text, ...patch };
    setTyped(next);
    const sec = Number(next.min) * 60 + Number(next.sec);
    if (sec >= REST_MIN && sec <= REST_MAX) save(sec);
  };
  const step = (by: number) => {
    haptic.tap();
    choose(clampRest((valid ? total : shown) + by));
  };
  if (index != null && !entry) return null;

  const field = (key: 'min' | 'sec', label: string, spoken: string) => (
    <View style={styles.field}>
      <TextInput
        value={text[key]}
        onChangeText={(value) => type({ [key]: value.replace(/\D/g, '') })}
        onBlur={() => valid && setTyped(null)}
        keyboardType="number-pad"
        selectTextOnFocus
        maxLength={key === 'min' ? 2 : 3}
        maxFontSizeMultiplier={1.2}
        accessibilityLabel={spoken}
        style={[styles.input, { backgroundColor: c.field, color: own == null && !typed ? c.muted : c.text }]}
      />
      <Text variant="small" color="muted">{label}</Text>
    </View>
  );
  const stepper = (by: number) => (
    <Tap onPress={() => step(by)} accessibilityLabel={t(by < 0 ? 'minus15' : 'plus15')} style={[styles.step, { backgroundColor: c.field }]}>
      <Text variant="headline">{by < 0 ? '−15' : '+15'}</Text>
    </Tap>
  );

  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <View style={styles.time}>
        {stepper(-15)}
        {field('min', t('minutesShort'), t('minutes'))}
        <Text variant="hero" style={styles.colon}>:</Text>
        {field('sec', t('secondsShort'), t('seconds'))}
        {stepper(15)}
      </View>
      <Text variant="small" color={valid ? 'muted' : 'danger'} style={{ textAlign: 'center' }}>{t('restRange')}</Text>
      <View style={{ gap: space.s }}>
        <Chips>
          <Chip
            label={off ? t('off') : usual == null ? t('restAuto') : `${t('restAuto')} (${clock(usual)})`}
            on={own == null}
            onPress={() => choose(null)}
          />
        </Chips>
        <Chips>
          {QUICK.map((sec) => <Chip key={sec} label={clock(sec)} on={own === sec} onPress={() => choose(sec)} />)}
        </Chips>
      </View>
      {index == null && <Text variant="small" color="muted">{t('restAutoHint')}</Text>}
      {index != null && running && <Text variant="small" color="muted">{t('restFromNext')}</Text>}
      <Button label={t('save')} onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  time: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center', gap: space.s },
  field: { alignItems: 'center', gap: space.xs, flex: 1, maxWidth: 88 },
  input: {
    width: '100%', height: 64, borderRadius: radius.field, borderCurve: 'continuous', textAlign: 'center', padding: 0,
    fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'],
  },
  colon: { lineHeight: 60 },
  step: { width: 56, height: 64, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
});
