import { CameraView, useCameraPermissions } from 'expo-camera';
import { useIsFocused, useLocalSearchParams, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Keyboard, Linking, StyleSheet, TextInput, View } from 'react-native';

import { dayKey } from '../../core/ease';
import { mealAt, type Meal } from '../../core/nutrition';
import { findByBarcode, FoodSearchError, normalizeBarcode } from '../../core/open-food';
import { openFound } from '../../features/food';
import { FoodSourceNote } from '../../features/FoodSourceNote';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { openFood } from '../../lib/open-food';
import { fullLibrary, langOf, useApp } from '../../state/store';
import { FormPage } from '../../ui/FormPage';
import { Button, Card, Group, Row, Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';

type State = 'ready' | 'loading' | 'missing' | 'busy' | 'failed';
const PROBLEM: Partial<Record<State, TextKey>> = { missing: 'scanMissing', busy: 'onlineBusy', failed: 'onlineFailed' };

/** Barcode scannen oder eintippen. Danach geht es mit den gefundenen Werten zum Lebensmittel. */
export default function Scan() {
  const c = useColors();
  const params = useLocalSearchParams<{ day?: string; meal?: Meal }>();
  const slot = { day: params.day ?? dayKey(Date.now()), meal: params.meal ?? mealAt(new Date().getHours()) };
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const focused = useIsFocused();
  const [permission, ask] = useCameraPermissions();
  const [state, setState] = useState<State>('ready');
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(false);
  // Die Kamera meldet denselben Code viele Male je Sekunde, schneller als der Zustand umschaltet.
  const busy = useRef(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && permission.status === 'undetermined') void ask();
  }, [permission, ask]);
  useEffect(() => () => request.current?.abort(), []);

  const lookUp = async (code: string) => {
    if (busy.current) return;
    busy.current = true;
    setState('loading');
    const stop = new AbortController();
    request.current = stop;
    try {
      const found = await findByBarcode(openFood, code, lang, stop.signal);
      if (stop.signal.aborted) return;
      if (found) {
        haptic.success();
        openFound(library, slot, found, true);
        return;
      }
      problem('missing');
    } catch (e) {
      if (!stop.signal.aborted) problem(e instanceof FoodSearchError ? e.reason : 'failed');
    }
  };
  const problem = (next: 'missing' | 'busy' | 'failed') => {
    haptic.warning();
    setState(next);
    AccessibilityInfo.announceForAccessibility(t(PROBLEM[next]!));
  };
  const again = () => {
    busy.current = false;
    setState('ready');
  };
  const submit = () => {
    const code = normalizeBarcode(typed);
    if (!code) {
      haptic.warning();
      setInvalid(true);
      return AccessibilityInfo.announceForAccessibility(t('barcodeInvalid'));
    }
    Keyboard.dismiss();
    busy.current = false;
    void lookUp(code);
  };

  return (
    <FormPage title={t('scanBarcode')} action={t('lookUp')} disabled={!typed.trim() || state === 'loading'} onCancel={() => router.back()} onSave={submit}>
      {permission?.granted ? (
        <View style={[styles.camera, { backgroundColor: c.card }]}>
          {focused && (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a'] }}
              onBarcodeScanned={state !== 'ready' ? undefined : ({ data }) => {
                const code = normalizeBarcode(data);
                if (code) void lookUp(code);
              }}
            />
          )}
          <View pointerEvents="none" style={[styles.frame, { borderColor: c.accent }]} />
          {state === 'loading' && <View style={styles.loading}><ActivityIndicator color="#fff" size="large" /></View>}
        </View>
      ) : permission && permission.status !== 'undetermined' && (
        <Group>
          <Row
            first
            icon="barcode.viewfinder"
            title={t('cameraOff')}
            detail={t('cameraOffBody')}
            onPress={() => void (permission.canAskAgain ? ask() : Linking.openSettings())}
            right={<Text variant="headline" color="accentText">{t(permission.canAskAgain ? 'allowCamera' : 'openSettings')}</Text>}
          />
        </Group>
      )}
      {PROBLEM[state] ? (
        <Card>
          <Text>{t(PROBLEM[state])}</Text>
          {state === 'missing' && <Button label={t('createYourself')} onPress={() => router.replace({ pathname: '/nutrition/food', params: { ...slot } })} />}
          {permission?.granted && <Button label={t('scanAgain')} kind="secondary" onPress={again} />}
        </Card>
      ) : permission?.granted && <Text color="muted" style={{ textAlign: 'center' }}>{t(state === 'loading' ? 'lookingUp' : 'scanHint')}</Text>}
      <View style={{ gap: space.s }}>
        <TextInput
          value={typed}
          onChangeText={(v) => {
            setInvalid(false);
            setTyped(v);
          }}
          placeholder={t('barcodeNumber')}
          placeholderTextColor={c.muted}
          accessibilityLabel={t('barcodeNumber')}
          keyboardType="number-pad"
          maxLength={20}
          maxFontSizeMultiplier={1.6}
          style={[styles.number, { backgroundColor: c.card, color: c.text }]}
        />
        {invalid && <Text variant="small" color="danger">{t('barcodeInvalid')}</Text>}
        <FoodSourceNote text="scanSource" />
      </View>
    </FormPage>
  );
}

const styles = StyleSheet.create({
  camera: { height: 260, borderRadius: radius.card, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  frame: { width: '78%', height: 120, borderWidth: 3, borderRadius: radius.field, borderCurve: 'continuous' },
  loading: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  number: { minHeight: 52, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17 },
});
