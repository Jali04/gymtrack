import { router } from 'expo-router';

import { findExercise } from '../core/exercises';
import type { Curve } from '../core/progress';
import type { Library } from '../core/types';
import { langOf, unitOf, useApp } from '../state/store';
import { Row } from '../ui/kit';
import { Spark } from '../ui/LineChart';
import { exerciseIcon } from './icons';
import { chartPoints, METRIC_NAME, valueText } from './progress';
import { t } from '../lib/i18n';

const SPARK_POINTS = 12;

/** Übung mit letztem Stand und kleiner Kurve */
export function ExerciseLine({ library, curve, first }: { library: Library; curve: Curve; first: boolean }) {
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const ex = findExercise(library, curve.exId);
  if (!ex) return null;
  const last = curve.points.findLast((p) => !p.eased) ?? curve.points[curve.points.length - 1];
  return (
    <Row
      first={first}
      icon={exerciseIcon(library, ex)}
      title={ex.name}
      detail={`${valueText(curve.metric, last.value, unit, lang)} · ${t(METRIC_NAME[curve.metric])}`}
      right={<Spark points={chartPoints(curve.points).slice(-SPARK_POINTS)} />}
      onPress={() => router.push({ pathname: '/progress/[id]', params: { id: ex.id } })}
    />
  );
}
