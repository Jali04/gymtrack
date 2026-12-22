import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clock } from '../core/format';
import {
  clampPlan, cuesAfter, intervalSet, positionAt, PRESETS, roundsDone, stepSec, workoutSec, type IntervalMode, type IntervalPlan,
} from '../core/intervals';
import { haptic } from '../lib/haptics';
import { t, type TextKey } from '../lib/i18n';
import { clearIntervals, scheduleIntervals } from '../lib/interval-notifications';
import { getState, restSoundOf, updatePrefs, useApp, workoutActions } from '../state/store';
import { CancelButton } from '../ui/CancelButton';
import { confirm } from '../ui/dialogs';
import { Button, Card, Tap, Text } from '../ui/kit';
import { radius, space, TOUCH, useColors } from '../ui/theme';
import { useNow } from '../ui/useNow';

const MODES: { mode: IntervalMode; label: TextKey }[] = [
  { mode: 'tabata', label: 'tabata' }, { mode: 'emom', label: 'emom' }, { mode: 'custom', label: 'intervalCustom' },
];

export default function IntervalsScreen() {
  const { index } = useLocalSearchParams<{ index?: string }>();
  const saved = useApp((s) => s.prefs.intervals);
  const [mode, setMode] = useState<IntervalMode>(saved ? 'custom' : 'tabata');
  const [plan, setPlan] = useState<IntervalPlan>(saved ? clampPlan(saved) : PRESETS.tabata);
  const [running, setRunning] = useState(false);

  const choose = (next: IntervalMode) => {
    haptic.tap();
    setMode(next);
    setPlan(next === 'custom' && saved ? clampPlan(saved) : PRESETS[next]);
  };
  // Wer eine Vorgabe ändert, hat eigene Intervalle.
  const change = (patch: Partial<IntervalPlan>) => {
    haptic.tap();
    const next = clampPlan({ ...plan, ...patch });
    setPlan(next);
    if (mode === 'emom' && !('restSec' in patch) && next.restSec === 0 && next.workSec === 60) return;
    setMode('custom');
    updatePrefs({ intervals: next });
  };
  const logged = useRef(false);
  const save = (rounds: number) => {
    // Doppeltipp, während das Blatt zugeht.
    if (logged.current) return;
    logged.current = true;
    workoutActions.addIntervals(intervalSet(mode, plan, rounds), index == null ? null : Number(index));
    router.back();
  };

  if (running) return <Running plan={plan} onSave={save} onStop={() => setRunning(false)} />;
  return <Setup mode={mode} plan={plan} onChoose={choose} onChange={change} onStart={() => {
    // Sonst meldet sich mittendrin die alte Satzpause, oder eine Satz-Zeit läuft weiter.
    workoutActions.skipRest();
    workoutActions.stopHolds();
    setRunning(true);
  }} />;
}

function Setup({ mode, plan, onChoose, onChange, onStart }: {
  mode: IntervalMode; plan: IntervalPlan; onChoose: (m: IntervalMode) => void;
  onChange: (p: Partial<IntervalPlan>) => void; onStart: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, padding: space.l, paddingBottom: insets.bottom + space.l, gap: space.l }}>
      <ScrollView contentContainerStyle={{ gap: space.l }}>
        <View style={{ flexDirection: 'row', gap: space.s }}>
          {MODES.map((m) => (
            <Tap
              key={m.mode}
              onPress={() => onChoose(m.mode)}
              accessibilityState={{ selected: m.mode === mode }}
              style={[styles.mode, { backgroundColor: m.mode === mode ? c.accent : c.field }]}>
              <Text variant="headline" color={m.mode === mode ? 'onAccent' : 'text'} numberOfLines={1} adjustsFontSizeToFit>{t(m.label)}</Text>
            </Tap>
          ))}
        </View>
        <Card>
          <Stepper label={t('intervalWork')} value={clock(plan.workSec)} onStep={(d) => onChange({ workSec: stepSec(plan.workSec, d) })} />
          <Stepper label={t('pause')} value={clock(plan.restSec)} onStep={(d) => onChange({ restSec: stepSec(plan.restSec, d) })} />
          <Stepper label={t('intervalRounds')} value={String(plan.rounds)} onStep={(d) => onChange({ rounds: plan.rounds + d })} />
        </Card>
        <Text color="muted" style={{ textAlign: 'center' }}>{t('intervalTotal', { time: clock(workoutSec(plan)) })}</Text>
      </ScrollView>
      <Button label={t('start')} icon="play.fill" onPress={onStart} />
    </View>
  );
}

function Stepper({ label, value, onStep }: { label: string; value: string; onStep: (direction: -1 | 1) => void }) {
  const c = useColors();
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: value }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment') onStep(1);
        if (e.nativeEvent.actionName === 'decrement') onStep(-1);
      }}
      // Ein Doppeltipp träfe sonst die Mitte der Zeile, also das Minus.
      onAccessibilityTap={() => {}}
      style={styles.stepper}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, minWidth: 0 }}>{label}</Text>
      <Tap onPress={() => onStep(-1)} accessibilityLabel={t('less', { what: label })} style={[styles.step, { backgroundColor: c.field }]}>
        <Text variant="title">−</Text>
      </Tap>
      <Text variant="title" maxFontSizeMultiplier={1.3} style={styles.value}>{value}</Text>
      <Tap onPress={() => onStep(1)} accessibilityLabel={t('moreOf', { what: label })} style={[styles.step, { backgroundColor: c.field }]}>
        <Text variant="title">+</Text>
      </Tap>
    </View>
  );
}

function Running({ plan, onSave, onStop }: { plan: IntervalPlan; onSave: (rounds: number) => void; onStop: () => void }) {
  useKeepAwake();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  // Gedachter Start: Nach einer Unterbrechung rückt er um deren Länge nach hinten.
  const [startedAt, setStartedAt] = useState(Date.now);
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const now = useNow(pausedAt == null);
  const elapsed = Math.max(0, ((pausedAt ?? now) - startedAt) / 1000);
  const { phase, round, leftSec, phaseSec } = positionAt(plan, elapsed);
  const left = Math.ceil(leftSec);
  const done = phase === 'done';
  const finishedRounds = roundsDone(plan, elapsed);

  // Aus Versehen heruntergewischt wäre alles weg.
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: false, headerLeft: () => null });
    return () => navigation.setOptions({ gestureEnabled: true, headerLeft: CancelButton });
  }, [navigation]);

  useEffect(() => {
    if (pausedAt == null) {
      void scheduleIntervals(startedAt, cuesAfter(plan, (Date.now() - startedAt) / 1000), restSoundOf(getState()));
    }
    return () => void clearIntervals();
  }, [plan, startedAt, pausedAt]);

  const label = { prepare: t('intervalPrepare'), work: t('intervalGo'), rest: t('pause'), done: t('intervalDone') }[phase];
  const last = useRef('');
  useEffect(() => {
    const moment = `${phase}/${round}`;
    if (last.current && last.current !== moment) haptic.success();
    if (last.current !== moment) AccessibilityInfo.announceForAccessibility(phase === 'work' ? `${label}, ${t('intervalRound', { n: round })}` : label);
    last.current = moment;
  }, [phase, round, label]);
  useEffect(() => {
    if (pausedAt == null && left > 0 && left <= 3) haptic.tap();
  }, [left, pausedAt]);

  const toggle = () => {
    haptic.tap();
    if (pausedAt == null) {
      setPausedAt(Date.now());
      return;
    }
    setStartedAt(startedAt + Date.now() - pausedAt);
    setPausedAt(null);
  };

  const discard = () => {
    if (finishedRounds) confirm(t('intervalDiscardTitle'), '', t('intervalDiscard'), onStop, true);
    else onStop();
  };

  const strong = phase === 'work' && pausedAt == null;
  const color = strong ? 'onAccent' : 'text';
  return (
    <View style={{ flex: 1, padding: space.l, paddingBottom: insets.bottom + space.l, gap: space.l }}>
      <View style={[styles.stage, { backgroundColor: strong ? c.accent : c.card }]}>
        <Text variant="title" color={color}>{pausedAt != null ? t('intervalPaused') : label}</Text>
        {!done && (
          <Text accessibilityRole="timer" color={color} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1} style={styles.count}>
            {phaseSec >= 60 ? clock(left) : left}
          </Text>
        )}
        <Text variant="headline" color={color}>{t('intervalRoundOf', { n: done ? finishedRounds : round, of: plan.rounds })}</Text>
      </View>
      {done || (pausedAt != null && finishedRounds > 0) ? (
        <Button label={finishedRounds === 1 ? t('intervalSaveOne') : t('intervalSave', { n: finishedRounds })} onPress={() => onSave(finishedRounds)} />
      ) : null}
      {(done || pausedAt != null) && <Button label={t('intervalDiscard')} kind="plain" onPress={discard} />}
      {/* Bleibt immer ganz unten: Ein Doppeltipp darf nicht auf „Verwerfen“ landen. */}
      {!done && <Button label={t(pausedAt == null ? 'intervalPause' : 'resume')} kind="secondary" onPress={toggle} />}
    </View>
  );
}

const styles = StyleSheet.create({
  mode: { flex: 1, minHeight: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.s, minHeight: 52 },
  step: { width: TOUCH, height: TOUCH, borderRadius: radius.field, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 64, textAlign: 'center', fontVariant: ['tabular-nums'] },
  stage: { flex: 1, borderRadius: radius.card, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', padding: space.l, gap: space.s },
  count: { fontSize: 150, lineHeight: 165, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
