import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { MUSCLE_GROUPS } from '../../core/muscle-data';
import { HELPERS, musclesPerWeek, type Level } from '../../core/progress';
import { muscleName } from '../../features/exercise-text';
import { LEVEL_NAME, setsText } from '../../features/progress';
import { t } from '../../lib/i18n';
import { fullLibrary, langOf, useApp } from '../../state/store';
import { BodyMap, useLevelColor } from '../../ui/BodyMap';
import { Card, Group, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

const LEVELS: Level[] = ['low', 'solid', 'high', 'veryHigh'];
/** Ab hier ist der Balken voll. */
const FULL = 20;

export default function Muscles() {
  const c = useColors();
  const color = useLevelColor();
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const now = useToday().getTime();
  const { groups, weeks } = useMemo(() => musclesPerWeek(library, now), [library, now]);
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Card>
        <BodyMap height={260} levels={Object.fromEntries(groups.map((g) => [g.id, g.level]))} />
        <View style={styles.legend}>
          {LEVELS.map((level) => (
            <View key={level} style={styles.key}>
              <View style={[styles.dot, { backgroundColor: color(level) }]} />
              <Text variant="small" color="muted">{t(LEVEL_NAME[level])}</Text>
            </View>
          ))}
        </View>
      </Card>
      <Group title={weeks ? t('musclesAverage', { n: weeks }) : t('musclesThisWeek')}>
        {groups.map((g, i) => {
          const group = MUSCLE_GROUPS.find((x) => x.id === g.id)!;
          // „Wenig“ wäre hier irreführend: Diese Muskeln arbeiten bei vielem mit.
          const helper = HELPERS.includes(g.id) && (g.level === 'none' || g.level === 'low');
          return (
            <View key={g.id} accessible style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
              <View style={styles.names}>
                <Text style={{ flex: 1 }}>{muscleName(group)}</Text>
                <Text style={{ fontVariant: ['tabular-nums'] }}>{setsText(g.sets, lang)}</Text>
              </View>
              <View style={[styles.track, { backgroundColor: c.field }]}>
                <View style={{ height: '100%', borderRadius: 3, width: `${Math.min(100, (g.sets / FULL) * 100)}%`, backgroundColor: color(g.level) }} />
              </View>
              <Text variant="small" color="muted">{helper ? t('helperMuscle') : t(LEVEL_NAME[g.level])}</Text>
            </View>
          );
        })}
      </Group>
      <Text variant="small" color="muted">{`${t('musclesInfo')} ${t('musclesOrientation')}`}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space.l, rowGap: space.xs },
  key: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  dot: { width: 12, height: 12, borderRadius: 3 },
  row: { paddingHorizontal: space.l, paddingVertical: space.m, gap: space.xs },
  names: { flexDirection: 'row', gap: space.m },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
