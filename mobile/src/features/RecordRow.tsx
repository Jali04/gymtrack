import { router } from 'expo-router';

import type { RecordEvent } from '../core/progress';
import { exerciseName, t } from '../lib/i18n';
import { langOf, unitOf, useApp } from '../state/store';
import { Row } from '../ui/kit';
import { recordText, shortDate, valueText } from './progress';

export function RecordRow({ record, first }: { record: RecordEvent; first: boolean }) {
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const [value, before] = [record.value, record.before].map((x) => valueText(record.kind, x, unit, lang));
  return (
    <Row
      first={first}
      icon="trophy.fill" tint="gold"
      title={exerciseName(record.name)}
      detail={[
        recordText(record, record.value, unit, lang),
        // Gerundet kann beides gleich aussehen.
        before !== value && t('wasBefore', { value: before }),
        shortDate(record.time),
      ].filter(Boolean).join(' · ')}
      onPress={() => router.push({ pathname: '/progress/[id]', params: { id: record.exId } })}
    />
  );
}
