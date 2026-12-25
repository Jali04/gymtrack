import { NativeTabs } from 'expo-router/native-tabs';
import { View } from 'react-native';

import { t } from '../../lib/i18n';
import { ModeFrame } from '../../features/ModeFrame';
import { Welcome } from '../../features/Welcome';
import { showsWelcome, useApp } from '../../state/store';
import { useColors } from '../../ui/theme';

export default function TabLayout() {
  const c = useColors();
  // Kein eigener Bildschirm: So gibt es nichts, wohin man zurückwischen könnte.
  if (useApp(showsWelcome)) return <Welcome />;
  return (
    <View style={{ flex: 1 }}>
      <NativeTabs tintColor={c.accentText} minimizeBehavior="never">
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf="dumbbell.fill" md="fitness_center" />
          <NativeTabs.Trigger.Label>{t('tabTraining')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="nutrition">
          <NativeTabs.Trigger.Icon sf="fork.knife" md="restaurant" />
          <NativeTabs.Trigger.Label>{t('tabNutrition')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="history">
          <NativeTabs.Trigger.Icon sf="clock.arrow.circlepath" md="history" />
          <NativeTabs.Trigger.Label>{t('tabHistory')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="progress">
          <NativeTabs.Trigger.Icon sf="chart.line.uptrend.xyaxis" md="trending_up" />
          <NativeTabs.Trigger.Label>{t('tabProgress')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="settings">
          <NativeTabs.Trigger.Icon sf="gearshape.fill" md="settings" />
          <NativeTabs.Trigger.Label>{t('tabSettings')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      <ModeFrame />
    </View>
  );
}
