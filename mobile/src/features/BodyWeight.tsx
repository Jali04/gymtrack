import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import { measurementsOf, weightCurve } from '../core/body';
import { t } from '../lib/i18n';
import { fullLibrary, langOf, measurementsReady, unitOf, useApp } from '../state/store';
import { Button, Group, Row } from '../ui/kit';
import { Spark } from '../ui/LineChart';
import { space } from '../ui/theme';
import { bodyWeightText, shortDate } from './progress';

const DAYS_SHOWN = 30;

/** Körpergewicht in der Übersicht: Stand, kleine Kurve und Eintragen. */
export function BodyWeight() {
  const library = useApp(fullLibrary);
  const ready = useApp(measurementsReady);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const list = useMemo(() => measurementsOf(library), [library]);
  const curve = useMemo(() => weightCurve(list), [list]);
  if (!ready) return null;
  return (
    <Group title={t('bodyWeight')}>
      {list.length ? (
        <Row
          first
          title={bodyWeightText(list[0].weight, unit, lang)}
          detail={`${t('weightLatest')} · ${shortDate(list[0].date)}`}
          onPress={() => router.push('/body')}
          right={curve.length > 1 ? <Spark points={curve.slice(-DAYS_SHOWN).map((p) => ({ time: p.time, value: p.average }))} /> : undefined}
        />
      ) : <Row first icon="scalemass.fill" quiet title={t('noWeight')} detail={t('noWeightBody')} />}
      <View style={{ paddingHorizontal: space.l, paddingBottom: space.l }}>
        <Button label={t('addWeight')} kind="secondary" icon="plus" onPress={() => router.push('/body/edit')} />
      </View>
    </Group>
  );
}
