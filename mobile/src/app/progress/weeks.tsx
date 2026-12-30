import { useMemo } from 'react';
import { ScrollView, View } from 'react-native';

import { filmWeeks } from '../../core/weeks';
import { WeekFilm, weeksText } from '../../features/WeekFilm';
import { t } from '../../lib/i18n';
import { fullLibrary, isReady, useApp } from '../../state/store';
import { Empty, Text } from '../../ui/kit';
import { space } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

export default function Weeks() {
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const now = useToday().getTime();
  const weeks = useMemo(() => filmWeeks(library, now), [library, now]);
  if (!ready) return null;
  if (!weeks.length) return <Empty icon="flame.fill" title={t('noWeeks')} body={t('noWeeksBody')} />;
  const text = weeksText(weeks);
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      {text && <Text variant="title" accessibilityRole="header">{text}</Text>}
      <WeekFilm weeks={weeks} />
      <View style={{ gap: space.xs }}>
        <Text variant="small" color="muted">{t('weeksLegend')}</Text>
        <Text variant="small" color="muted">{t('weeksAway')}</Text>
      </View>
    </ScrollView>
  );
}
