import { useWindowDimensions, View } from 'react-native';

import { weekGlow } from '../core/glow';
import { weeklyGoal } from '../core/progress';
import type { Library } from '../core/types';
import { thisWeek } from '../core/workout';
import { t } from '../lib/i18n';
import { Card, Text } from '../ui/kit';
import { space, useColors } from '../ui/theme';
import { glowNames, GlowFigure } from './GlowFigure';
import { mobilityText } from './history';

/** Ein Strich je Training bis zum Wochenziel. Wer mehr macht, bekommt dafür keinen eigenen: Mehr ist nicht besser. */
export function GoalBar({ done, goal, small }: { done: number; goal: number; small?: boolean }) {
  const c = useColors();
  // Bei einem hohen Ziel sind die Striche schmal und sähen mit dickem Rand gefüllt aus.
  const many = goal > 7;
  return (
    <View accessible accessibilityLabel={t('goalOf', { n: done, goal })} style={{ flexDirection: 'row', gap: many ? 2 : space.xs, ...(small ? { width: 90 } : { alignSelf: 'stretch' }) }}>
      {Array.from({ length: goal }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 8, borderRadius: 4, ...(i < done ? { backgroundColor: c.glowHigh } : { borderWidth: many ? 1 : 1.5, borderColor: c.muted }) }} />
      ))}
    </View>
  );
}

/** Mehr Namen würden die Karte überladen, die Figur zeigt alle. */
const SHOWN = 4;

/** Die Woche mit der glühenden Figur. null, solange nichts trainiert ist. */
export function WeekGlow({ library, now, height = 130 }: { library: Library; now: number; height?: number }) {
  const { workouts, mobility } = thisWeek(library, new Date(now));
  const levels = weekGlow(library, now);
  const ids = Object.keys(levels);
  const bigText = useWindowDimensions().fontScale > 1.2;
  if (!workouts && !mobilityText(mobility)) return null;
  const goal = weeklyGoal(library);
  const names = glowNames(ids);
  return (
    <Card style={bigText ? { gap: space.l } : { flexDirection: 'row', alignItems: 'center', gap: space.l }}>
      <View style={{ gap: space.s, ...(!bigText && { flex: 1 }) }}>
        <Text variant="label" color="muted">{t('thisWeek')}</Text>
        {workouts > 0 && (
          <>
            <Text variant="title">{workouts > goal ? t('workoutsCount', { n: workouts }) : t('goalOf', { n: workouts, goal })}</Text>
            <GoalBar done={workouts} goal={goal} />
          </>
        )}
        {!!mobilityText(mobility) && <Text variant="small" color="muted">{mobilityText(mobility)}</Text>}
        {names.length > 0 && (
          <Text variant="small" color="muted" accessibilityLabel={t('trainedThisWeek', { names: names.join(', ') })}>
            {names.length > SHOWN ? t('andMore', { names: names.slice(0, SHOWN).join(', '), n: names.length - SHOWN }) : names.join(', ')}
          </Text>
        )}
      </View>
      {ids.length > 0 && <GlowFigure levels={levels} height={height} />}
    </Card>
  );
}
