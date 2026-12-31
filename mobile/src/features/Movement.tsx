import { router } from 'expo-router';
import { View } from 'react-native';

import { dayKey } from '../core/ease';
import { clock } from '../core/format';
import { activeMs, isPaused } from '../core/run';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { movement } from '../lib/movement';
import { useRun } from '../state/run';
import { useSteps } from '../state/steps';
import { langOf, useApp } from '../state/store';
import { Button, Card, Group, Row, Text } from '../ui/kit';
import { space } from '../ui/theme';
import { useNow } from '../ui/useNow';
import { useToday } from '../ui/useToday';
import { distanceText } from './run';

/** Schritte von heute. Ohne iPhone gibt es sie nicht. */
export function StepsRow() {
  const { source, days, read } = useSteps();
  const today = days[dayKey(useToday().getTime())];
  if (!movement) return null;
  return (
    <Group>
      <Row
        first
        icon="figure.walk"
        title={t('steps')}
        detail={!source ? t('stepsHint') : today == null ? t(read ? 'stepsUnknown' : 'stepsLoading') : t('stepsToday', { n: today.toLocaleString(locale()) })}
        onPress={() => router.push('/steps')}
      />
    </Group>
  );
}

/** Der laufende Lauf, ganz oben auf der Trainingsseite */
export function RunCard() {
  const { run, track } = useRun();
  const lang = useApp(langOf);
  const paused = !run || isPaused(run);
  const now = useNow(!paused);
  if (!run) return null;
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color={paused ? 'warn' : 'accentText'}>{t(paused ? 'runPaused' : 'runRunning')}</Text>
        <Text variant="hero" style={{ fontVariant: ['tabular-nums'] }}>{distanceText(track?.meters ?? 0, lang)}</Text>
        <Text color="muted" style={{ fontVariant: ['tabular-nums'] }}>{clock(activeMs(run, now) / 1000)}</Text>
      </View>
      <Button
        label={t('runOpen')}
        icon="figure.run"
        onPress={() => {
          haptic.tap();
          router.push('/run');
        }}
      />
    </Card>
  );
}
