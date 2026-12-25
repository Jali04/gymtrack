import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { findExercise, isAssisted } from '../../core/exercises';
import { change, exerciseProgress, isWork, weightCurve, type Curve, type ExerciseBest } from '../../core/progress';
import { dayText, setText } from '../../features/history';
import { BEST_NAME, chartPoints, METRIC_NAME, METRIC_SHORT, shortDate, valueText } from '../../features/progress';
import { exerciseName, t } from '../../lib/i18n';
import { fullLibrary, langOf, unitOf, useApp } from '../../state/store';
import { Card, Empty, Group, Icon, Row, Text } from '../../ui/kit';
import { LineChart } from '../../ui/LineChart';
import { Segments } from '../../ui/Segments';
import { space } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

const RANGES = { '3m': 91, '1y': 365, all: Infinity };
type Range = keyof typeof RANGES;
const DAY_MS = 86_400_000;
const RECENT = 5;

export default function ExerciseProgressPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const { curve, bests, done } = useMemo(() => exerciseProgress(library, id), [library, id]);
  const name = exerciseName(findExercise(library, id)?.name ?? done[0]?.entry.exName ?? '?');
  // Beim Gewicht gehören die Wiederholungen dazu.
  const bestText = ({ kind, value, set }: ExerciseBest) =>
    `${valueText(kind, value, unit, lang)}${kind === 'weight' ? ` × ${set.reps}` : ''}`;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl, flexGrow: 1 }}>
      <Stack.Screen options={{ title: '' }} />
      <Text variant="title" accessibilityRole="header">{name}</Text>
      {!done.length && <Empty icon="chart.line.uptrend.xyaxis" title={t('noProgress')} body={t('neverTrained')} />}
      {curve && <CurveCard curve={curve} />}
      {done.length > 0 && isAssisted(library, done[0].entry) && <Text color="muted">{t('noCurveAssisted')}</Text>}
      {bests.length > 0 && (
        <Group title={t('bests')}>
          {bests.map((b, i) => (
            <Row
              key={b.kind}
              first={i === 0}
              icon="trophy.fill" tint="gold"
              title={bestText(b)}
              detail={`${t(BEST_NAME[b.kind])} · ${shortDate(b.time)}`}
            />
          ))}
        </Group>
      )}
      {done.length > 0 && (
        <Group title={t('recentWorkouts')}>
          {done.slice(0, RECENT).map(({ workout, entry }, i) => (
            <Row
              key={`${workout.id}-${i}`}
              first={i === 0}
              title={dayText(workout)}
              detail={[
                entry.sets.filter(isWork).map((s) => setText(library, entry, { ...s, rpe: null }, unit, lang)).join(', '),
                entry.eased ? t('easedPoint') : '',
              ].filter(Boolean).join(' · ')}
              onPress={() => router.push({ pathname: '/history/[id]', params: { id: workout.id } })}
            />
          ))}
        </Group>
      )}
    </ScrollView>
  );
}

const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

function CurveCard({ curve: main }: { curve: Curve }) {
  const heaviest = useMemo(() => weightCurve(main), [main]);
  const [byWeight, setByWeight] = useState(false);
  const curve = byWeight && heaviest ? heaviest : main;
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const now = useToday().getTime();
  const inRange = (range: Range) => curve.points.filter((p) => now - p.time <= RANGES[range] * DAY_MS);
  // Beginnt mit dem kürzesten Zeitraum, in dem schon eine Kurve zu sehen ist.
  const [range, setRange] = useState<Range>(() => (inRange('3m').length > 2 ? '3m' : inRange('1y').length > 2 ? '1y' : 'all'));
  const [selected, setSelected] = useState<number | null>(null);
  const points = inRange(range);
  const text = (value: number) => valueText(curve.metric, value, unit, lang);
  const shown = (selected == null ? points.findLast((p) => !p.eased) : points[selected]) ?? points[points.length - 1];
  const percent = selected == null ? change(curve.metric, points) : null;
  const name = t(METRIC_NAME[curve.metric]);
  const full = points.filter((p) => !p.eased);
  const summary = full.length > 1
    ? t('curveSummary', { name, from: text(full[0].value), to: text(full[full.length - 1].value), n: points.length })
    : shown ? t('curveOne', { name, to: text(shown.value) }) : t('noneInRange');
  const longer = now - curve.points[0].time > RANGES['3m'] * DAY_MS;
  return (
    <Card>
      {heaviest && (
        <Segments
          options={[['main', upper(t(METRIC_SHORT[main.metric]))], ['weight', t(METRIC_NAME.weight)]]}
          value={curve === main ? 'main' : 'weight'}
          onChange={(next) => {
            setSelected(null);
            setByWeight(next === 'weight');
          }}
          label={t('curveShows')}
          hint={t('curveShows')}
        />
      )}
      <View style={{ gap: 2 }}>
        {!heaviest && <Text variant="label" color="muted">{name}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: space.m }}>
          <Text variant="hero" style={{ fontVariant: ['tabular-nums'] }}>{shown ? text(shown.value) : '–'}</Text>
          {percent != null && Math.abs(percent) >= 0.5 && (
            <Text variant="label" color={percent > 0 ? 'accentText' : 'muted'}>{t('changeSince', { change: `${percent > 0 ? '+' : '−'}${Math.abs(Math.round(percent))} %`, date: shortDate(full[0].time) })}</Text>
          )}
        </View>
        {shown && <Text variant="small" color="muted">{[shortDate(shown.time), shown.eased ? t('easedPoint') : ''].filter(Boolean).join(' · ')}</Text>}
      </View>
      {points.length > 1 ? (
        <LineChart
          points={chartPoints(points)}
          selected={selected}
          onSelect={setSelected}
          label={summary}
          valueLabel={shown ? `${text(shown.value)}, ${shortDate(shown.time)}` : ''}
          from={shortDate(points[0].time)}
          to={shortDate(points[points.length - 1].time)}
        />
      ) : <Text color="muted">{t(!points.length ? 'noneInRange' : curve.points.length > 1 ? 'oneInRange' : 'oneMore')}</Text>}
      {longer && (
        <Segments
          options={[['3m', t('range3m')], ['1y', t('range1y')], ['all', t('rangeAll')]]}
          value={range}
          onChange={(next) => {
            setSelected(null);
            setRange(next);
          }}
        />
      )}
      {(curve.metric === 'e1rm' || curve.metric === 'load') && (
        <View style={{ flexDirection: 'row', gap: space.s }}>
          <Icon name="info.circle.fill" size={16} color="muted" />
          <Text variant="small" color="muted" style={{ flex: 1 }}>{t(curve.metric === 'e1rm' ? 'metricE1rmHint' : 'metricLoadHint')}</Text>
        </View>
      )}
      {points.some((p) => p.eased) && <Text variant="small" color="muted">{t('easedLegend')}</Text>}
    </Card>
  );
}
