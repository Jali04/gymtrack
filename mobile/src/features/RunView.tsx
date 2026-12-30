import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { clock, numberText } from '../core/format';
import { isRun } from '../core/run';
import { bestTimes, doneRuns, jumpedFar, runWeeks, type RunWeek } from '../core/run-stats';
import type { Library, Workout } from '../core/types';
import { t } from '../lib/i18n';
import { movement } from '../lib/movement';
import { useRun } from '../state/run';
import { useSteps } from '../state/steps';
import { storage } from '../state/storage';
import { langOf, useApp } from '../state/store';
import { Button, Card, Group, Icon, Row, Text } from '../ui/kit';
import { Column } from '../ui/motion';
import { radius, space, useColors } from '../ui/theme';
import { dayText } from './history';
import { StepsRow } from './Movement';
import { shortDate } from './progress';
import { healthId, healthRows, runDetails, runPart } from './run';
import { startRun } from './start-run';

const SHOWN = 3;

/** Die Seite „Laufen“ im Tab „Training“. `quiet`: Wer krank ist, soll nicht zum Laufen gedrängt werden. */
export function RunView({ library, now, quiet }: { library: Library; now: number; quiet: boolean }) {
  const scope = useApp((s) => s.scope);
  const current = useApp((s) => s.current);
  const lang = useApp(langOf);
  const { run } = useRun();
  const { runs: health } = useSteps();
  // Nur für den Abgleich mit Apple Health
  const busy = health.length ? current : null;
  const runs = useMemo(() => doneRuns(library), [library]);
  const bests = useMemo(() => bestTimes(runs, storage.routes(scope)), [runs, scope]);
  const rows = useMemo(
    () => [...runs.map((r) => r.workout), ...healthRows(library, health, busy)].sort((a, b) => b.startTime - a.startTime),
    [runs, library, health, busy],
  );
  const weeks = runWeeks(runs, now);
  // Verglichen wird auch mit Läufen aus Apple Health. Sonst wäre „länger als alle“ falsch.
  const jumped = !quiet && jumpedFar(health.length ? doneRuns({ ...library, workouts: rows }) : runs, now);
  const furthest = runs.reduce((most, r) => (r.km > (most?.km ?? 0) ? r : most), runs[0]);

  return (
    <>
      {quiet && (
        <Card style={{ flexDirection: 'row' }}>
          <Icon name="bed.double.fill" color="red" />
          <Text variant="small" style={{ flex: 1 }}>{t('easeInSick')}</Text>
        </Card>
      )}
      {!run && !current && (
        <View style={{ gap: space.m }}>
          {movement && <Button label={t('runStart')} icon="figure.run" kind={quiet ? 'secondary' : 'primary'} style={{ minHeight: 64 }} onPress={() => void startRun()} />}
          {movement && (
            <View style={styles.line}>
              <Icon name="location.fill" size={14} color="muted" />
              <Text variant="small" color="muted" style={{ flex: 1 }}>{t('runStartHint')}</Text>
            </View>
          )}
          <Button label={t(movement ? 'runLogTreadmill' : 'runLog')} icon="pencil" kind="secondary" onPress={() => router.push('/run/log')} />
        </View>
      )}
      {runs.length > 0 && <WeeksCard weeks={weeks} />}
      {jumped && (
        <Card style={{ flexDirection: 'row' }}>
          <Icon name="leaf.fill" color="teal" />
          <Text variant="small" style={{ flex: 1 }}>{t('runJump')}</Text>
        </Card>
      )}
      {rows.length ? (
        <Group title={t('runRecent')}>
          {rows.slice(0, SHOWN).map((w, i) => <RunLine key={w.id} library={library} workout={w} first={i === 0} />)}
          {rows.length > SHOWN && <Row icon="clock.arrow.circlepath" quiet title={t('runAll')} onPress={() => router.navigate({ pathname: '/history', params: { runs: String(Date.now()) } })} />}
        </Group>
      ) : !quiet && (
        <Card>
          <Text variant="headline">{t('runNone')}</Text>
          <Text color="muted">{t('runNoneBody')}</Text>
        </Card>
      )}
      {!!furthest?.km && (
        <Group title={t('runBest')}>
          {bests.map((b, i) => (
            <Row
              key={b.km} first={i === 0} icon="trophy.fill" tint="gold" title={`${b.km} km`} detail={dayText(b.workout)}
              right={<Text variant="headline" style={styles.number}>{clock(b.secs)}</Text>} onPress={() => open(b.workout)}
            />
          ))}
          <Row
            first={!bests.length} icon="trophy.fill" tint="gold" title={t('runFurthest')} detail={dayText(furthest.workout)}
            right={<Text variant="headline" style={styles.number}>{`${numberText(furthest.km, lang)} km`}</Text>} onPress={() => open(furthest.workout)}
          />
          {movement && <Text variant="small" color="muted" style={styles.note}>{t('runBestHint')}</Text>}
        </Group>
      )}
      <StepsRow />
    </>
  );
}

const open = (w: Workout) => router.push({ pathname: '/history/[id]', params: { id: w.id } });

function RunLine({ library, workout, first }: { library: Library; workout: Workout; first: boolean }) {
  const lang = useApp(langOf);
  const health = healthId(workout);
  // Steckt der Lauf in einem größeren Training, sagt der Name, in welchem.
  const alone = isRun(library, workout);
  return (
    <Row
      first={first}
      icon="figure.run"
      title={runDetails(runPart(library, workout), lang).join(' · ') || t('run')}
      detail={[dayText(workout), health ? `${t('runFromHealth')} · ${t('runNotCounted')}` : !alone && (workout.templateName ?? t('freeWorkout'))].filter(Boolean).join(' · ')}
      onPress={() => (health ? router.push({ pathname: '/run/[id]', params: { id: health } }) : open(workout))}
    />
  );
}

const BAR_AREA = 56;
/** Platz für die Zahl über dem höchsten Balken */
const LABEL = 22;

function WeeksCard({ weeks }: { weeks: RunWeek[] }) {
  const c = useColors();
  const lang = useApp(langOf);
  const week = weeks[weeks.length - 1];
  const highest = Math.max(...weeks.map((w) => w.km));
  const kmText = (km: number) => `${numberText(km, lang, 1)} km`;
  // Nur die Zeit eingetragen: „0 km“ sähe aus wie eine Woche ohne Lauf.
  const timeOnly = ({ km, secs }: RunWeek) => !km && secs > 0;
  const spoken = weeks.map((w) => `${t('weekOf', { date: shortDate(w.start) })}: ${timeOnly(w) ? clock(w.secs) : kmText(w.km)}`).join('. ');
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color="accentText">{t('thisWeek')}</Text>
        <Text variant="hero" style={styles.number}>{timeOnly(week) ? clock(week.secs) : kmText(week.km)}</Text>
        <Text color="muted">{[t(week.runs === 1 ? 'runCountOne' : 'runCount', { n: week.runs }), week.km > 0 && week.secs > 0 && clock(week.secs)].filter(Boolean).join(' · ')}</Text>
      </View>
      {highest > 0 && (
        <View accessible accessibilityLabel={`${t('runWeeks')}. ${spoken}`} style={{ gap: space.xs }}>
          <View style={{ height: BAR_AREA + LABEL, flexDirection: 'row', alignItems: 'flex-end', gap: space.s }}>
            {weeks.map((w, i) => (
              <View key={w.start} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
                {w.km > 0 ? (
                  <>
                    <Text variant="label" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>{numberText(w.km, lang, w.km < 10 ? 1 : 0)}</Text>
                    <Column height={Math.max(3, (w.km / highest) * BAR_AREA)} style={[styles.bar, { backgroundColor: i === weeks.length - 1 ? c.accent : c.line }]} />
                  </>
                ) : <View style={[styles.none, { backgroundColor: c.line }]} />}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s }}>
            <Text variant="small" color="muted" style={{ flexShrink: 1 }}>{shortDate(weeks[0].start)}</Text>
            <Text variant="small" color="muted" style={{ flexShrink: 1 }}>{t('thisWeek')}</Text>
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  number: { fontVariant: ['tabular-nums'] },
  note: { paddingHorizontal: space.l, paddingBottom: space.l, paddingTop: space.s },
  bar: { alignSelf: 'stretch', borderRadius: radius.field / 2, borderCurve: 'continuous' },
  none: { alignSelf: 'stretch', height: 3, borderRadius: 2 },
});
