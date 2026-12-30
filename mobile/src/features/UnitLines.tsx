import { StyleSheet, View } from 'react-native';

import { clock } from '../core/format';
import { unitOf, valueText } from '../core/sports';
import type { WorkoutEntry } from '../core/types';
import { t } from '../lib/i18n';
import { langOf, useApp } from '../state/store';
import { Text } from '../ui/kit';
import { space } from '../ui/theme';
import { fieldName } from './sports';

/** Alle Werte einer Einheit untereinander */
export function UnitLines({ entry }: { entry: WorkoutEntry }) {
  const lang = useApp(langOf);
  const { fields, values, secs, effort } = unitOf(entry);
  const lines = [
    [t('duration'), clock(secs)],
    // Beim Zähler und bei Runden steht das Wort schon links.
    ...fields.filter((f) => values[f.id] != null).map((f) => [fieldName(f), f.kind === 'distance' ? valueText(f, values[f.id], lang) : String(values[f.id])]),
    ...(effort ? [[t('unitEffort'), t('effortOf', { n: effort })]] : []),
  ];
  return (
    <View style={{ gap: space.m }}>
      {lines.map(([name, value]) => (
        <View key={name} accessible style={styles.line}>
          <Text color="muted">{name}</Text>
          <Text variant="headline" style={styles.value}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.m },
  value: { flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
