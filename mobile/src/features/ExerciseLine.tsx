import { router } from 'expo-router';

import { findExercise } from '../core/exercises';
import type { Curve } from '../core/progress';
import type { Library } from '../core/types';
import { langOf, unitOf, useApp } from '../state/store';
import { Row } from '../ui/kit';
import { Spark } from '../ui/LineChart';
import { exerciseIcon } from './icons';
import { chartPoints, METRIC_SHORT, valueText } from './progress';
import { exerciseName, t } from '../lib/i18n';

const SPARK_POINTS = 12;

/** Übung mit letztem Stand und kleiner Kurve */
export function ExerciseLine({ library, curve, first }: { library: Library; curve: Curve; first: boolean }) {
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const ex = findExercise(library, curve.exId);
  if (!ex) return null;
  const last = curve.points.findLast((p) => !p.eased) ?? curve.points[curve.points.length - 1];
  const spark = chartPoints(curve.points.filter((p) => !p.eased)).slice(-SPARK_POINTS);
  return (
    <Row
      first={first}
      icon={exerciseIcon(library, ex)}
      title={exerciseName(ex.name)}
      detail={`${valueText(curve.metric, last.value, unit, lang)} · ${t(METRIC_SHORT[curve.metric])}`}
      right={spark.length > 1 ? <Spark points={spark} /> : undefined}
      onPress={() => router.push({ pathname: '/progress/[id]', params: { id: ex.id } })}
    />
  );
}
