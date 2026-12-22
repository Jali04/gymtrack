import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { clock } from '../../core/format';
import type { Template, Workout } from '../../core/types';
import { newWorkout, repeatWorkout, todaysPlan, workoutFromTemplate } from '../../core/workout';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { GUEST } from '../../state/storage';
import { fullLibrary, getState, isReady, useApp, workoutActions } from '../../state/store';
import { DevBadge } from '../../ui/DevBadge';
import { Button, Card, Group, Row, Text } from '../../ui/kit';
import { Screen } from '../../ui/Screen';
import { space } from '../../ui/theme';
import { useNow } from '../../ui/useNow';

function begin(workout: Workout) {
  haptic.press();
  workoutActions.start(workout);
  router.push('/workout');
}

const count = (n: number) => (n === 1 ? t('exerciseCount') : t('exercisesCount', { n }));

let resumed = false;

export default function TrainingScreen() {
  const library = useApp(fullLibrary);
  const current = useApp((s) => s.current);
  const ready = useApp(isReady);
  const guest = useApp((s) => s.scope === GUEST);

  // Beim App-Start direkt zurück ins laufende Training.
  useEffect(() => {
    if (!resumed && getState().current) router.push('/workout');
    resumed = true;
  }, []);

  const today = todaysPlan(library);
  const templates = library.templates.filter(
    (x) => x.type === 'training' && !(today.kind === 'template' && x.id === today.template.id),
  );
  const last = library.workouts[0];

  return (
    <Screen title={t('tabTraining')} right={<DevBadge />}>
      {current ? <RunningCard workout={current} /> : !ready ? <LoadingCard /> : (
        <>
          {today.kind === 'template' && <TodayCard template={today.template} />}
          {today.kind === 'rest' && (
            <Card>
              <Text variant="label" color="accentText">{t('today')}</Text>
              <Text variant="title">{t('restDay')}</Text>
              <Text color="muted">{t('restDayBody')}</Text>
            </Card>
          )}
          <View style={{ gap: space.m }}>
            <Button
              label={t('freeWorkout')}
              icon="plus"
              kind={today.kind === 'template' ? 'secondary' : 'primary'}
              onPress={() => begin(newWorkout())}
            />
            {last && (
              <Button
                label={t('repeatLast')}
                icon="arrow.counterclockwise"
                kind="secondary"
                onPress={() => begin(repeatWorkout(library, last))}
              />
            )}
          </View>
        </>
      )}
      {!current && ready && (
        <Group title={t('templates')}>
          {templates.map((x, i) => (
            <Row
              key={x.id}
              first={i === 0}
              title={x.name}
              detail={count(x.exerciseIds.length)}
              onPress={() => begin(workoutFromTemplate(x))}
              right={<Text variant="headline" color="accentText">{t('start')}</Text>}
            />
          ))}
          {!library.templates.length && (
            <Row first title={guest ? t('noTemplates') : t('noTemplatesAccount')} />
          )}
        </Group>
      )}
    </Screen>
  );
}

function TodayCard({ template }: { template: Template }) {
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color="accentText">{t('today')}</Text>
        <Text variant="hero">{template.name}</Text>
        <Text color="muted">{count(template.exerciseIds.length)}</Text>
      </View>
      <Button label={t('start')} icon="play.fill" onPress={() => begin(workoutFromTemplate(template))} />
    </Card>
  );
}

function RunningCard({ workout }: { workout: Workout }) {
  const now = useNow();
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color="accentText">{t('running')}</Text>
        <Text variant="hero" style={{ fontVariant: ['tabular-nums'] }}>{clock((now - workout.startTime) / 1000)}</Text>
        <Text color="muted">{workout.templateName ?? t('freeWorkout')}</Text>
      </View>
      <Button label={t('resume')} icon="play.fill" onPress={() => router.push('/workout')} />
    </Card>
  );
}

/** Direkt nach dem Anmelden, bis Übungen und Vorlagen aus dem Konto da sind. */
function LoadingCard() {
  const sync = useApp((s) => s.sync);
  if (sync === 'syncing') {
    return (
      <Card style={{ alignItems: 'center' }}>
        <ActivityIndicator />
        <Text color="muted">{t('loadingAccount')}</Text>
      </Card>
    );
  }
  if (sync === 'consent') {
    return (
      <Card>
        <Text variant="headline">{t('syncConsent')}</Text>
        <Button label={t('consentTitle')} onPress={() => router.push('/consent')} />
      </Card>
    );
  }
  if (sync === 'expired') {
    return (
      <Card>
        <Text variant="headline">{t('sessionExpired')}</Text>
        <Button label={t('signIn')} onPress={() => router.push('/sign-in')} />
      </Card>
    );
  }
  return (
    <Card>
      <Text variant="headline">{t('loadingFailed')}</Text>
      <Button label={t('retry')} onPress={() => void syncNow()} />
    </Card>
  );
}
