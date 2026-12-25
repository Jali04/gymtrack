import { CameraView, type BarcodeScanningResult, useCameraPermissions } from 'expo-camera';
import { useIsFocused, useLocalSearchParams, router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Keyboard, Linking, Platform, StyleSheet, TextInput, View } from 'react-native';

import { dayKey } from '../../core/ease';
import { mealAt, type Meal } from '../../core/nutrition';
import { findByBarcode, foodOfCode, FoodSearchError, normalizeBarcode } from '../../core/open-food';
import { openFound } from '../../features/food';
import { FoodSourceNote } from '../../features/FoodSourceNote';
import { haptic } from '../../lib/haptics';
import { t, type TextKey } from '../../lib/i18n';
import { openFood } from '../../lib/open-food';
import { fullLibrary, langOf, products, useApp } from '../../state/store';
import { FormPage } from '../../ui/FormPage';
import { Button, Card, Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';

type State = 'ready' | 'loading' | 'missing' | 'busy' | 'failed';
const PROBLEM: Partial<Record<State, TextKey>> = { missing: 'scanMissing', busy: 'onlineBusy', failed: 'onlineFailed' };

const FRAME = 120;

/** Barcode scannen oder eintippen. Danach geht es mit den gefundenen Werten zum Lebensmittel. */
export default function Scan() {
  const c = useColors();
  const params = useLocalSearchParams<{ day?: string; meal?: Meal }>();
  const slot = { day: params.day ?? dayKey(Date.now()), meal: params.meal ?? mealAt(new Date().getHours()) };
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const focused = useIsFocused();
  const [permission, ask, refresh] = useCameraPermissions();
  const [state, setState] = useState<State>('ready');
  const [typed, setTyped] = useState('');
  const [invalid, setInvalid] = useState(false);
  // Die Kamera meldet denselben Code viele Male je Sekunde, schneller als der Zustand umschaltet.
  const busy = useRef(false);
  const box = useRef({ width: 0, height: 0 });
  // Mit Tastatur läge das Feld sonst hinter dem Knopf.
  const typing = useKeyboardHeight() != null;
  const asked = useRef('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain && permission.status === 'undetermined') void ask();
  }, [permission, ask]);
  // Zurück aus den Einstellungen
  useEffect(() => {
    const listener = AppState.addEventListener('change', (now) => {
      if (now === 'active') void refresh();
    });
    return () => listener.remove();
  }, [refresh]);
  useEffect(() => () => request.current?.abort(), []);

  const lookUp = async (code: string) => {
    if (busy.current) return;
    busy.current = true;
    const mine = foodOfCode(library, products(), code);
    if (mine) {
      haptic.success();
      router.replace({ pathname: '/nutrition/amount', params: { ...slot, food: mine.id } });
      return;
    }
    asked.current = code;
    setState('loading');
    AccessibilityInfo.announceForAccessibility(t('lookingUp'));
    const stop = new AbortController();
    request.current = stop;
    try {
      const found = await findByBarcode(openFood, code, lang, stop.signal);
      if (stop.signal.aborted) return;
      if (found) {
        haptic.success();
        openFound(library, products(), slot, found, true);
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
  /** Gesucht wird im ganzen Kamerabild, auch neben dem sichtbaren Teil. Gemeint ist der Code im Rahmen. */
  const isInFrame = ({ bounds }: BarcodeScanningResult) => {
    if (Platform.OS !== 'ios' || !bounds?.size.width || !box.current.width) return true;
    const x = bounds.origin.x + bounds.size.width / 2;
    const y = bounds.origin.y + bounds.size.height / 2;
    return Math.abs(x - box.current.width / 2) < box.current.width * 0.39 && Math.abs(y - box.current.height / 2) < FRAME / 2;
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
    <FormPage title={t('scanBarcode')} action={t('lookUp')} disabled={!typed.trim() || state === 'missing'} busy={state === 'loading'} onCancel={() => router.back()} onSave={submit}>
      {/* Bis die Antwort da ist, hält eine leere Fläche den Platz frei. Sonst rutscht das Feld weg, sobald die Kamera kommt. */}
      {typing ? null : !permission || permission.status === 'undetermined' ? <View style={[styles.camera, { backgroundColor: c.card }]} /> : permission.granted ? (
        <View
          onLayout={(e) => {
            box.current = e.nativeEvent.layout;
          }}
          style={[styles.camera, { backgroundColor: c.card }]}>
          {focused && (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a'] }}
              onBarcodeScanned={state !== 'ready' ? undefined : (result) => {
                const code = isInFrame(result) && normalizeBarcode(result.data);
                if (code) void lookUp(code);
              }}
            />
          )}
          <View pointerEvents="none" style={[styles.frame, { borderColor: c.accent }]} />
          {state === 'loading' && <View style={styles.loading}><ActivityIndicator color="#fff" size="large" /></View>}
        </View>
      ) : (
        <Card>
          <Text>{t('cameraOff')}</Text>
          <Button label={t(permission.canAskAgain ? 'allowCamera' : 'cameraSettings')} kind="secondary" onPress={() => void (permission.canAskAgain ? ask() : Linking.openSettings())} />
        </Card>
      )}
      {PROBLEM[state] ? (
        <Card>
          <Text>{t(PROBLEM[state])}</Text>
          <Button label={t('createYourself')} kind={state === 'missing' ? 'primary' : 'secondary'} onPress={() => router.replace({ pathname: '/nutrition/food', params: { ...slot, code: asked.current } })} />
          {permission?.granted && <Button label={t('scanAgain')} kind="secondary" onPress={again} />}
        </Card>
      ) : (state === 'loading' || ((!permission || permission.granted || permission.status === 'undetermined') && !typing)) && <Text color="muted" style={{ textAlign: 'center' }}>{t(state === 'loading' ? 'lookingUp' : 'scanHint')}</Text>}
      <View style={{ gap: space.s }}>
        <TextInput
          value={typed}
          onChangeText={(v) => {
            setInvalid(false);
            if (state !== 'loading') again();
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
  frame: { width: '78%', height: FRAME, borderWidth: 3, borderRadius: radius.field, borderCurve: 'continuous' },
  loading: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  number: { minHeight: 52, borderRadius: radius.card, borderCurve: 'continuous', paddingHorizontal: space.l, fontSize: 17 },
});
