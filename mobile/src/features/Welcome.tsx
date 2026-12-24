import { router } from 'expo-router';
import { useEffect } from 'react';
import { Image, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { env, legalUrls } from '../lib/env';
import { t, type TextKey } from '../lib/i18n';
import { langOf, updatePrefs, useApp } from '../state/store';
import { DevBadge } from '../ui/DevBadge';
import { Badge, Button, Text, type IconName } from '../ui/kit';
import { space, useColors } from '../ui/theme';
import { launch } from './launch';

const POINTS: [IconName, TextKey, TextKey][] = [
  ['dumbbell.fill', 'welcomeTrain', 'welcomeTrainBody'],
  ['chart.line.uptrend.xyaxis', 'welcomeProgress', 'welcomeProgressBody'],
  ['hand.raised.fill', 'welcomeData', 'welcomeDataBody'],
];

/** Das Erste, was neue Nutzer sehen. Alles Weitere erklärt sich dort, wo man es braucht. */
export function Welcome() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const lang = useApp(langOf);
  useEffect(() => {
    launch.resumed = true;
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + space.xl }]}>
        <View style={styles.head}>
          <Image source={require('../../assets/icon.png')} style={[styles.logo, { borderColor: c.line }]} accessible={false} />
          <DevBadge />
        </View>
        <View style={{ gap: space.s }}>
          <Text variant="hero" accessibilityRole="header">DSCPLN</Text>
          <Text color="muted">{t('welcomeBody')}</Text>
        </View>
        <View style={{ gap: space.l }}>
          {POINTS.map(([icon, title, body]) => (
            <View key={title} accessible style={styles.point}>
              <Badge icon={icon} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="headline">{t(title)}</Text>
                <Text color="muted">{t(body)}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.m }]}>
        <Button label={t('startWithoutAccount')} onPress={() => updatePrefs({ welcomed: true })} />
        {env.supabase && <Button kind="secondary" label={t('signInOrCreate')} onPress={() => router.push('/sign-in')} />}
        <Button kind="plain" label={t('privacy')} onPress={() => void Linking.openURL(legalUrls(lang).privacy)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: space.xl, gap: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { width: 72, height: 72, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  point: { flexDirection: 'row', gap: space.m },
  footer: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.s },
});
