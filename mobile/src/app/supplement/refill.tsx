import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { doseOf, intakesOf, MAX_STOCK, parseAmount, refilled, restOf } from '../../core/supplements';
import { StockHint } from '../../features/StockHint';
import { amountText, unitSpoken, unitText } from '../../features/supplement';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { fullLibrary, langOf, saveSupplement, supplementsReady, useApp } from '../../state/store';
import { Button, Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';

export default function Refill() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useApp(fullLibrary);
  const ready = useApp(supplementsReady);
  const lang = useApp(langOf);
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const left = useRef(false);
  const supplement = library.supplements?.find((x) => x.id === id);
  if (!supplement || !ready) return null;
  const taken = intakesOf(library, id);
  const rest = restOf(supplement, taken);
  const { unit } = supplement.dose;

  const amount = parseAmount(text, lang, MAX_STOCK);

  const save = () => {
    if (!amount) {
      haptic.warning();
      setTried(true);
      return AccessibilityInfo.announceForAccessibility(t('amountInvalid'));
    }
    if (left.current) return;
    left.current = true;
    haptic.success();
    saveSupplement(supplement, refilled(supplement, amount, taken));
    syncSoon();
    router.back();
  };

  return (
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="title">{supplement.name}</Text>
        <Text color="muted">{rest == null ? t('refillFirst') : t('refillNow', { amount: amountText(rest, unit, lang) })}</Text>
      </View>
      <View style={[styles.field, { backgroundColor: c.field }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="0"
          placeholderTextColor={c.muted}
          accessibilityLabel={`${t('refillAmount')} ${unit ? unitSpoken(unit) : ''}`}
          keyboardType="decimal-pad"
          autoFocus
          maxLength={12}
          maxFontSizeMultiplier={1.2}
          style={[styles.input, { color: c.text }]}
        />
        {unit && <Text color="muted">{unitText(unit)}</Text>}
      </View>
      {tried && !amount && <Text variant="small" color="danger">{t('amountInvalid')}</Text>}
      <StockHint rest={amount && amount + (rest ?? 0)} dose={doseOf(supplement)} unit={unit} />
      <Button label={t('refillDone')} disabled={!text.trim()} onPress={save} />
      {rest != null && <Text variant="small" color="muted">{t('refillFix')}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: space.s, borderRadius: radius.button, borderCurve: 'continuous', paddingHorizontal: space.l },
  input: { flex: 1, minHeight: 56, fontSize: 28, fontWeight: '700', padding: 0 },
});
