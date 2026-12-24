import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { measurementsOf, weightCurve, weightTrend, type WeightPoint } from '../../core/body';
import { numberText, weightIn } from '../../core/format';
import type { Measurement } from '../../core/types';
import { LoadingCard } from '../../features/LoadingCard';
import { bodyWeightNumber, bodyWeightText, shortDate } from '../../features/progress';
import { t } from '../../lib/i18n';
import { fullLibrary, langOf, measurementsReady, unitOf, useApp } from '../../state/store';
import { Button, Card, Empty, Group, Icon, Row, Text } from '../../ui/kit';
import { LineChart } from '../../ui/LineChart';
import { Segments } from '../../ui/Segments';
import { space } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

const RANGES = { '3m': 91, '1y': 365, all: Infinity };
type Range = keyof typeof RANGES;
const DAY_MS = 86_400_000;
const SHOWN = 10;
const MORE = 50;

export default function BodyPage() {
  const library = useApp(fullLibrary);
  const ready = useApp(measurementsReady);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const [count, setCount] = useState(SHOWN);
  const list = useMemo(() => measurementsOf(library), [library]);
  const curve = useMemo(() => weightCurve(list), [list]);
  const shown = list.slice(0, count);
  const detail = (m: Measurement) => [shortDate(m.date), m.bf ? `${numberText(m.bf, lang)} %` : '', m.note].filter(Boolean).join(' · ');
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl, flexGrow: 1 }}>
      {!ready ? <LoadingCard /> : !list.length ? <Empty icon="scalemass.fill" title={t('noWeight')} body={t('noWeightBody')} /> : <WeightCard curve={curve} list={list} />}
      <Button label={t('addWeight')} icon="plus" onPress={() => router.push('/body/edit')} />
      {ready && list.length > 0 && (
        <Group title={t('measurements')}>
          {shown.map((m, i) => (
            <Row key={m.id} first={i === 0} title={bodyWeightText(m.weight, unit, lang)} detail={detail(m)} onPress={() => router.push({ pathname: '/body/edit', params: { id: m.id } })} />
          ))}
          {shown.length < list.length && <Row title={t('moreMeasurements')} right={<Icon name="chevron.down" size={14} color="muted" />} onPress={() => setCount(count + MORE)} />}
        </Group>
      )}
    </ScrollView>
  );
}

function WeightCard({ curve, list }: { curve: WeightPoint[]; list: Measurement[] }) {
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const now = useToday().getTime();
  const inRange = (range: Range) => curve.filter((p) => now - p.time <= RANGES[range] * DAY_MS);
  const [range, setRange] = useState<Range>(() => (inRange('3m').length > 1 ? '3m' : inRange('1y').length > 1 ? '1y' : 'all'));
  const [selected, setSelected] = useState<number | null>(null);
  const points = inRange(range);
  const text = (kg: number) => bodyWeightText(kg, unit, lang);
  const shown = (selected == null ? undefined : points[selected]) ?? curve[curve.length - 1];
  const trend = useMemo(() => weightTrend(list, now), [list, now]);
  // Erst runden, dann vergleichen: „+0 kg“ sagt nichts.
  const change = trend == null ? null : Number(weightIn(trend, unit).toFixed(1));
  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="label" color="muted">{t('weightAverage')}</Text>
        <Text variant="hero" style={{ fontVariant: ['tabular-nums'] }}>{text(shown.average)}</Text>
        <Text variant="small" color="muted">{t('weightUntil', { date: shortDate(shown.time) })}</Text>
        {/* Beim Entlangfahren nur unsichtbar, sonst rutschte die Kurve unter dem Finger weg. */}
        {change != null && (
          <Text variant="small" color="muted" accessibilityElementsHidden={selected != null} importantForAccessibility={selected == null ? 'auto' : 'no-hide-descendants'} style={{ opacity: selected == null ? 1 : 0 }}>
            {change === 0 ? t('weightSteady') : t('weightTrend', { change: `${change > 0 ? '+' : '−'}${bodyWeightNumber(Math.abs(trend!), unit, lang)}`, unit })}
          </Text>
        )}
      </View>
      {points.length > 1 ? (
        <LineChart
          points={points.map((p) => ({ time: p.time, value: p.average }))}
          selected={selected}
          onSelect={setSelected}
          label={t('weightSummary', { from: text(points[0].average), to: text(points[points.length - 1].average) })}
          valueLabel={`${text(shown.average)}, ${shortDate(shown.time)}`}
          from={shortDate(points[0].time)}
          to={shortDate(points[points.length - 1].time)}
        />
      ) : <Text color="muted">{t(curve.length > 1 ? 'weightNoneInRange' : 'weightOneMore')}</Text>}
      {now - curve[0].time > RANGES['3m'] * DAY_MS && (
        <Segments
          options={[['3m', t('range3m')], ['1y', t('range1y')], ['all', t('rangeAll')]]}
          value={range}
          onChange={(next) => {
            setSelected(null);
            setRange(next);
          }}
        />
      )}
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <Icon name="info.circle.fill" size={16} color="muted" />
        <Text variant="small" color="muted" style={{ flex: 1 }}>{t('weightWhy')}</Text>
      </View>
    </Card>
  );
}
