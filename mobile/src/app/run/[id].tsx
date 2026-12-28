import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { runWorkout } from '../../core/run';
import { dayText } from '../../features/history';
import { RunStats } from '../../features/RouteCard';
import { haptic } from '../../lib/haptics';
import { locale, t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { adoptHealthRun } from '../../state/run';
import { useSteps } from '../../state/steps';
import { fullLibrary, isReady, useApp } from '../../state/store';
import { Button, Text } from '../../ui/kit';
import { space } from '../../ui/theme';

/** Ein Lauf aus Apple Health. Er wird hier nur gelesen. Ins Training kommt er erst auf Tippen. */
export default function HealthRunPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { runs } = useSteps();
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const [adopted, setAdopted] = useState(false);
  const run = runs.find((x) => x.id === id);
  if (!run) return null;
  const workout = runWorkout(library, run, t('run'));
  const adopt = () => {
    if (adopted) return;
    setAdopted(true);
    const saved = adoptHealthRun(run);
    haptic.success();
    void syncNow();
    router.replace({ pathname: '/history/[id]', params: { id: saved.id } });
  };
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl }}>
      <View style={{ gap: space.xs }}>
        <Text variant="hero" accessibilityRole="header">{t('run')}</Text>
        <Text color="muted">{`${dayText(workout)} · ${new Date(run.startTime).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`}</Text>
        <Text color="muted">{t('runSource', { name: run.source })}</Text>
      </View>
      <RunStats workout={workout} />
      {ready && (
        <View style={{ gap: space.m }}>
          <Button label={t('runAdopt')} icon="plus" busy={adopted} onPress={adopt} />
          <Text variant="small" color="muted">{t('runAdoptBody')}</Text>
        </View>
      )}
    </ScrollView>
  );
}
