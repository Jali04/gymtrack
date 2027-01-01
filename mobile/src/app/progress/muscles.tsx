import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { MUSCLE_GROUPS } from '../../core/muscle-data';
import { HELPERS, musclesPerWeek } from '../../core/progress';
import { BodyMap, periodName } from '../../features/BodyMap';
import { muscleName } from '../../features/exercise-text';
import { LEVEL_NAME, setsText } from '../../features/progress';
import { t } from '../../lib/i18n';
import { figureOf, fullLibrary, langOf, updatePrefs, useApp } from '../../state/store';
import { Group, Text } from '../../ui/kit';
import { Segments } from '../../ui/Segments';
import { space, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

/** Ab hier ist der Balken voll. */
const FULL = 20;

export default function Muscles() {
  const c = useColors();
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const figure = useApp(figureOf);
  const now = useToday().getTime();
  const muscles = useMemo(() => musclesPerWeek(library, now), [library, now]);
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Group title={periodName(muscles)}>
        <View style={{ padding: space.l, gap: space.l }}>
          <BodyMap height={320} muscles={muscles} />
          <Segments label={t('figure')} hint={t('figure')} value={figure} onChange={(next) => updatePrefs({ figure: next })}
            options={[['male', t('figureMale')], ['female', t('figureFemale')]]} style={{ alignSelf: 'center', width: 200 }} />
        </View>
      </Group>
      <Group title={t('musclesWeek')}>
        {muscles.groups.map((g, i) => {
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
                <View style={{ height: '100%', borderRadius: 3, width: `${Math.min(100, (g.sets / FULL) * 100)}%`, backgroundColor: c.accentText }} />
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
  row: { paddingHorizontal: space.l, paddingVertical: space.m, gap: space.xs },
  names: { flexDirection: 'row', gap: space.m },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
