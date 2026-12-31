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

/**
 * Die Woche mit der glühenden Figur. null, solange nichts trainiert ist.
 * Mit `children` (Fortschritt) steht sie immer da, zählt auch die Sätze und zeigt die Zeilen darunter.
 */
export function WeekGlow({ library, now, height = 130, children }: { library: Library; now: number; height?: number; children?: React.ReactNode }) {
  const { workouts, sets, mobility } = thisWeek(library, new Date(now));
  const levels = weekGlow(library, now);
  const ids = Object.keys(levels);
  const bigText = useWindowDimensions().fontScale > 1.2;
  const full = !!children;
  const details = [full && sets > 0 && `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')}`, mobilityText(mobility)].filter(Boolean).join(' · ');
  if (!full && !workouts && !details) return null;
  const goal = weeklyGoal(library);
  const names = glowNames(ids);
  return (
    <Card style={{ gap: space.l }}>
      <View style={bigText ? { gap: space.l } : { flexDirection: 'row', alignItems: 'center', gap: space.l }}>
        <View style={{ gap: space.s, ...(!bigText && { flex: 1 }) }}>
          <Text variant="label" color="muted">{t('thisWeek')}</Text>
          {(full || workouts > 0) && (
            <>
              <Text variant="title">{full || workouts <= goal ? t('goalOf', { n: workouts, goal }) : t('workoutsCount', { n: workouts })}</Text>
              <GoalBar done={workouts} goal={goal} />
            </>
          )}
          {!!details && <Text variant="small" color="muted">{details}</Text>}
          {names.length > 0 && (
            <Text variant="small" color="muted" accessibilityLabel={t('trainedThisWeek', { names: names.join(', ') })}>
              {names.length > SHOWN ? t('andMore', { names: names.slice(0, SHOWN).join(', '), n: names.length - SHOWN }) : names.join(', ')}
            </Text>
          )}
        </View>
        {(full || ids.length > 0) && <GlowFigure levels={levels} height={height} />}
      </View>
      {children}
    </Card>
  );
}
