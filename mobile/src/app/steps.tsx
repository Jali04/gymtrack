import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';

import { dayTime } from '../core/ease';
import { averageSteps, lastDays } from '../core/steps';
import { shortDate } from '../features/progress';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { movement } from '../lib/movement';
import { connectSteps, disconnectSteps, useSteps } from '../state/steps';
import { BarChart } from '../ui/BarChart';
import { dayTitle } from '../ui/DayBar';
import { confirm, notice } from '../ui/dialogs';
import { Button, Card, Empty, Icon, Text } from '../ui/kit';
import { Segments } from '../ui/Segments';
import { space } from '../ui/theme';
import { useToday } from '../ui/useToday';

const RANGES = { '7': 7, '30': 30, '90': 90 };
type Range = keyof typeof RANGES;

export default function StepsPage() {
  const { source, days, failed, read } = useSteps();
  const [busy, setBusy] = useState(false);
  const now = useToday().getTime();
  const connect = async () => {
    if (busy) return;
    setBusy(true);
    const before = source;
    const answer = await connectSteps();
    setBusy(false);
    if (answer === 'denied') confirm(t('stepsNoPermission'), t('stepsNoPermissionBody'), t('cameraSettings'), () => void Linking.openSettings());
    else if (answer === 'empty') notice(t('stepsEmptyHealth'), t('stepsEmptyHealthBody'));
    else if (before && answer === 'phone') notice(t('stepsNoHealth'), t('stepsNoHealthBody'));
    else haptic.success();
  };

  if (!source) {
    return (
      <View style={{ flex: 1, padding: space.l, paddingBottom: space.xl * 2, gap: space.l }}>
        <Empty icon="figure.walk" title={t('stepsTitle')} body={t('stepsBody')} />
        <Button label={t('stepsConnect')} icon="heart.fill" busy={busy} onPress={() => void connect()} />
      </View>
    );
  }
  const health = source === 'health';
  const any = Object.keys(days).length > 0;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      {any ? <StepsCard now={now} /> : (read || !failed) && <Card><Text color="muted">{t(!read ? 'stepsLoading' : health ? 'stepsNone' : 'stepsNonePhone')}</Text></Card>}
      {failed && (
        <Card>
          <Text>{t('stepsFailed')}</Text>
          <Button label={t('stepsRetry')} kind="secondary" busy={busy} onPress={() => void connect()} />
        </Card>
      )}
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
          <Icon name={health ? 'heart.fill' : 'figure.walk'} color={health ? 'red' : 'accentText'} />
          <Text variant="headline" style={{ flex: 1 }}>{t(health ? 'stepsFromHealth' : 'stepsFromPhone')}</Text>
        </View>
        <Text variant="small" color="muted">{t(health ? 'stepsFromHealthBody' : 'stepsFromPhoneBody')}</Text>
        {!health && !failed && movement?.sources().health && <Button label={t('stepsUseHealth')} kind="secondary" busy={busy} onPress={() => void connect()} />}
      </Card>
      <Button label={t('stepsStop')} kind="quiet" onPress={() => confirm(t('stepsStopTitle'), t('stepsStopBody'), t('stepsStopConfirm'), disconnectSteps, true)} />
    </ScrollView>
  );
}

function StepsCard({ now }: { now: number }) {
  const { days } = useSteps();
  const [range, setRange] = useState<Range>('7');
  const [selected, setSelected] = useState<number | null>(null);
  const list = lastDays(days, RANGES[range], now);
  const shown = list[selected ?? list.length - 1];
  const average = averageSteps(list, now);
  const text = (n: number | null) => (n == null ? t('stepsUnknown') : n.toLocaleString(locale()));
  const title = dayTitle(shown.day, list[list.length - 1].day);
  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="label" color="muted">{title}</Text>
        <Text variant="hero" style={{ fontVariant: ['tabular-nums'] }}>{text(shown.steps)}</Text>
        {average != null && <Text variant="small" color="muted">{t('stepsAverage', { n: text(average) })}</Text>}
      </View>
      <BarChart
        values={list.map((x) => x.steps)}
        selected={selected}
        onSelect={setSelected}
        label={t('stepsSummary', { n: list.length })}
        valueLabel={`${title}: ${text(shown.steps)}`}
        from={shortDate(dayTime(list[0].day))}
        to={t('today')}
      />
      <Segments
        options={[['7', t('days7')], ['30', t('days30')], ['90', t('days90')]]}
        value={range}
        onChange={(next) => {
          setSelected(null);
          setRange(next);
        }}
      />
    </Card>
  );
}
