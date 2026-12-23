import { router } from 'expo-router';

import { findExercise } from '../core/exercises';
import type { RecordEvent } from '../core/progress';
import type { Library } from '../core/types';
import { t } from '../lib/i18n';
import { langOf, unitOf, useApp } from '../state/store';
import { Row } from '../ui/kit';
import { recordText, shortDate, valueText } from './progress';

export function RecordRow({ library, record, first }: { library: Library; record: RecordEvent; first: boolean }) {
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const before = t('wasBefore', { value: valueText(record.kind, record.before, unit, lang) });
  return (
    <Row
      first={first}
      icon="trophy.fill"
      title={findExercise(library, record.exId)?.name ?? record.name}
      detail={`${recordText(record, record.value, unit, lang)} · ${before} · ${shortDate(record.time)}`}
      onPress={() => router.push({ pathname: '/progress/[id]', params: { id: record.exId } })}
    />
  );
}
