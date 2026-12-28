import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clock } from '../../core/format';
import { activeMs, isPaused, MIN_METERS, runPace } from '../../core/run';
import { distanceText } from '../../features/run';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { runActions, useRun, type RunState } from '../../state/run';
import { langOf, useApp } from '../../state/store';
import { confirm, notice } from '../../ui/dialogs';
import { Button, Card, Icon, Text } from '../../ui/kit';
import { space } from '../../ui/theme';
import { useNow } from '../../ui/useNow';

/** Kommt so lange kein guter Punkt, sagt die Seite Bescheid. */
const STALE_MS = 10_000;
const GOOD = 30;

export default function RunScreen() {
  const state = useRun();
  // Während das Blatt nach dem Beenden zugeht, gibt es keinen Lauf mehr.
  return state.run ? <ActiveRun {...state} run={state.run} /> : null;
}

function ActiveRun({ run, track, last, loading }: RunState & { run: NonNullable<RunState['run']> }) {
  const insets = useSafeAreaInsets();
  const lang = useApp(langOf);
  const paused = isPaused(run);
  const now = useNow(!paused);
  const seconds = activeMs(run, now) / 1000;
  const meters = track?.meters ?? 0;
  const signal = paused ? 'runPausedBody' : !last || now - last[0] > STALE_MS ? 'runSearching' : last[3] > GOOD ? 'runWeak' : 'runReady';

  const finish = () => confirm(t('runFinishTitle'), meters < MIN_METERS ? t('runFinishShort') : '', t('runSave'), () => {
    const done = runActions.finish();
    if (!done) return;
    haptic.success();
    void syncNow();
    router.replace({ pathname: '/summary', params: { id: done.id } });
  });
  const discard = () => confirm(t('runDiscardTitle'), t('runDiscardBody'), t('runDiscard'), () => {
    haptic.warning();
    runActions.discard();
    router.back();
  }, true);
  const resume = async () => {
    haptic.press();
    if (!(await runActions.resume())) notice(t('runFailed'));
  };

  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom + space.l }}>
      <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l, flexGrow: 1, justifyContent: 'center' }}>
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <Text variant="label" color={paused ? 'warn' : 'accentText'}>{t(paused ? 'runPaused' : 'runRunning')}</Text>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 68, fontWeight: '800', letterSpacing: -1.5, fontVariant: ['tabular-nums'] }}>
            {distanceText(meters, lang)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: space.m }}>
          <Value value={clock(seconds)} label={t('runTime')} />
          <Value value={runPace(meters, seconds) || '–:––'} label={t('runPaceAverage')} />
        </View>
        {!!track?.splits.length && (
          <Text color="muted" style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>
            {t('runSplit', { n: track.splits.length, time: clock(track.splits.at(-1)!) })}
          </Text>
        )}
        <View style={{ flexDirection: 'row', gap: space.s, justifyContent: 'center' }}>
          <Icon name="location.fill" size={16} color={signal === 'runReady' ? 'accentText' : 'muted'} />
          <Text variant="small" color="muted" style={{ flexShrink: 1 }}>{[t(signal), !paused && t('runKeeps')].filter(Boolean).join(' ')}</Text>
        </View>
      </ScrollView>
      <View style={{ paddingHorizontal: space.l, gap: space.m }}>
        {paused
          ? <Button label={t('runResume')} icon="play.fill" busy={loading} onPress={() => void resume()} />
          : <Button label={t('runPause')} icon="pause.fill" busy={loading} onPress={() => { haptic.press(); runActions.pause(); }} />}
        <Button label={t('runFinish')} icon="stop.fill" kind="secondary" disabled={loading} onPress={finish} />
        {paused && <Button label={t('runDiscard')} kind="danger" onPress={discard} />}
      </View>
    </View>
  );
}

const Value = ({ value, label }: { value: string; label: string }) => (
  <Card style={{ flex: 1, alignItems: 'center', gap: space.xs }}>
    <Text variant="hero" numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'] }}>{value}</Text>
    <Text variant="small" color="muted">{label}</Text>
  </Card>
);
