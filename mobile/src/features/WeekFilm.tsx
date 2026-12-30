import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import type { FilmWeek } from '../core/weeks';
import { possibleWeeks } from '../core/weeks';
import { t } from '../lib/i18n';
import { Icon, Text } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';
import { ABSENCE_COLOR, ABSENCE_ICON, ABSENCE_NAME } from './absence';
import { glowNames, GlowFigure } from './GlowFigure';
import { shortDate } from './progress';

/** „In 9 von 10 möglichen Wochen trainiert“, null solange es zu wenige sind */
export function weeksText(weeks: FilmWeek[]): string | null {
  const sum = possibleWeeks(weeks);
  return sum && t('weeksTrained', { n: sum.trained, of: sum.possible });
}

/** Jede Woche eine Figur. Wer krank oder weg war, sieht eine Farbe statt einer Lücke. */
export function WeekFilm({ weeks }: { weeks: FilmWeek[] }) {
  const [width, setWidth] = useState(0);
  // Schmaler passt „Vacation“ nicht mehr hinein.
  const columns = useWindowDimensions().fontScale > 1.2 || width < 4 * 75 + 3 * space.s ? 3 : 4;
  const cell = Math.floor((width - (columns - 1) * space.s) / columns);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {width > 0 && weeks.map((week, i) => <WeekCell key={week.start} week={week} width={cell} now={i === weeks.length - 1} />)}
    </View>
  );
}

/** Was die Farben bedeuten, nur für das, was vorkommt */
export function AwayLegend({ weeks }: { weeks: FilmWeek[] }) {
  const modes = [...new Set(weeks.flatMap((w) => w.away ?? []))];
  if (!modes.length) return null;
  return (
    <View style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.l, rowGap: space.xs }}>
        {modes.map((mode) => (
          <View key={mode} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Icon name={ABSENCE_ICON[mode]} size={14} color={ABSENCE_COLOR[mode]} />
            <Text variant="small">{t(ABSENCE_NAME[mode])}</Text>
          </View>
        ))}
      </View>
      <Text variant="small" color="muted">{t('weeksAway')}</Text>
    </View>
  );
}

function WeekCell({ week: { start, workouts, glows, away }, width, now }: { week: FilmWeek; width: number; now: boolean }) {
  const c = useColors();
  const date = shortDate(start);
  const count = t(workouts === 1 ? 'workoutsCountOne' : 'workoutsCount', { n: workouts });
  const names = glowNames(Object.keys(glows));
  const spoken = [now ? t('thisWeek') : t('weekOf', { date }), (workouts > 0 || !away) && count, away && t(ABSENCE_NAME[away]), names.length > 0 && t('trainedThisWeekShort', { names: names.join(', ') })];
  return (
    <View
      accessible
      accessibilityLabel={spoken.filter(Boolean).join('. ')}
      style={{ width, alignItems: 'center', gap: space.xs, paddingVertical: space.s, borderRadius: radius.field, borderCurve: 'continuous', backgroundColor: away ? `${c[ABSENCE_COLOR[away]]}2e` : c.field, ...(now && { borderWidth: 1.5, borderColor: c.accentText, paddingVertical: space.s - 1.5 }) }}>
      <GlowFigure levels={glows} height={Math.min(84, width)} />
      <View style={{ minHeight: 18, flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: width - space.s }}>
        {away && <Icon name={ABSENCE_ICON[away]} size={13} color={ABSENCE_COLOR[away]} />}
        {workouts > 0 ? <Text variant="label" maxFontSizeMultiplier={1.3}>{`${workouts}×`}</Text>
          : away && <Text variant="small" maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 1 }}>{t(ABSENCE_NAME[away])}</Text>}
      </View>
      <Text variant="small" color="muted" numberOfLines={1} maxFontSizeMultiplier={1.3}>{date}</Text>
    </View>
  );
}
