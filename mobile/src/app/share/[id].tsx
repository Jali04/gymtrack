import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Switch, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type Svg from 'react-native-svg';

import { NOTHING_EXTRA } from '../../core/share-image';
import { SHARE_HEIGHT, SHARE_WIDTH, shareExtras, ShareImage, shareRoute, shareSpoken } from '../../features/ShareImage';
import { clearExports, shareFile } from '../../lib/files';
import { t } from '../../lib/i18n';
import { storage } from '../../state/storage';
import { figureOf, fullLibrary, langOf, unitOf, useApp } from '../../state/store';
import { FIGURES } from '../../ui/body-figures';
import { notice } from '../../ui/dialogs';
import { Button, Group, Row, Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';

/** Erst ansehen, dann teilen. Das Bild entsteht hier und verlässt das Handy nur über das Teilen-Menü. */
export default function ShareWorkout() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const figure = FIGURES[useApp(figureOf)];
  const scope = useApp((s) => s.scope);
  const image = useRef<Svg>(null);
  const [options, setOptions] = useState(NOTHING_EXTRA);
  const [busy, setBusy] = useState(false);
  const [routes] = useState(() => storage.routesOf(scope, id));
  // iOS meldet nicht jeden Abbruch im Teilen-Menü. Beim Verlassen der Seite ist es sicher zu.
  useEffect(() => clearExports, []);
  const { width, height } = useWindowDimensions();
  const workout = library.workouts.find((w) => w.id === id);
  if (!workout) return null;
  const route = shareRoute(library, workout, routes);
  const extras = shareExtras(library, workout, route);
  // iOS speichert das Bild so groß, wie es angelegt ist. Kleiner wird es nur fürs Auge.
  const scale = Math.min(1, (height * 0.52) / SHARE_HEIGHT, (width - 2 * space.l) / SHARE_WIDTH);
  const share = async () => {
    if (busy || !image.current) return;
    setBusy(true);
    try {
      const png = await new Promise<string>((done, failed) => {
        setTimeout(() => failed(new Error('timeout')), 8000);
        image.current!.toDataURL((data) => (data ? done(data) : failed(new Error('empty'))), { width: SHARE_WIDTH, height: SHARE_HEIGHT });
      });
      // Nicht auf das Menü warten, sonst bliebe der Knopf nach einem stillen Abbruch hängen.
      void shareFile('dscpln.png', png.replace(/\s/g, ''), 'base64').catch(() => notice(t('shareFailed')));
    } catch {
      notice(t('shareFailed'));
    } finally {
      setBusy(false);
    }
  };
  const shown = { library, workout, route, options, unit, lang };
  const toggle = (key: keyof typeof options, label: string) => (
    <Switch value={options[key]} onValueChange={(on) => setOptions({ ...options, [key]: on })} accessibilityLabel={label} trackColor={{ true: c.accentText }} />
  );
  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom + space.s }}>
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <View accessible accessibilityRole="image" accessibilityLabel={shareSpoken(shown)} style={{ alignSelf: 'center', width: SHARE_WIDTH * scale, height: SHARE_HEIGHT * scale, borderRadius: radius.card, overflow: 'hidden', borderWidth: 1, borderColor: c.line }}>
          <View style={{ width: SHARE_WIDTH, height: SHARE_HEIGHT, transform: [{ scale }], transformOrigin: 'top left' }}>
            <ShareImage ref={image} {...shown} figure={figure} />
          </View>
        </View>
        {(extras.weights || extras.route || extras.effort) && (
          <Group title={t('shareAdd')}>
            {extras.weights && <Row first title={t('shareWeights')} right={toggle('weights', t('shareWeights'))} />}
            {extras.route && <Row first={!extras.weights} title={t('shareRoute')} detail={t('shareRouteHint')} right={toggle('route', t('shareRoute'))} />}
            {extras.effort && <Row first={!extras.weights && !extras.route} title={t('unitEffort')} right={toggle('effort', t('unitEffort'))} />}
          </Group>
        )}
        <Text variant="small" color="muted" style={{ textAlign: 'center' }}>{t('shareLocal')}</Text>
      </ScrollView>
      <Button label={t('shareIt')} icon="square.and.arrow.up.fill" busy={busy} onPress={() => void share()} style={{ marginHorizontal: space.l }} />
    </View>
  );
}
