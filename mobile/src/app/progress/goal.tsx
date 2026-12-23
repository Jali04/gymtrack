import { router } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView } from 'react-native';

import { weeklyGoal } from '../../core/progress';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { fullLibrary, isReady, saveWeeklyGoal, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { Button, Text } from '../../ui/kit';
import { space } from '../../ui/theme';

const CHOICES = [1, 2, 3, 4, 5, 6, 7];

export default function WeeklyGoal() {
  const goal = useApp((s) => weeklyGoal(fullLibrary(s)));
  const ready = useApp(isReady);
  // Auch wer das Blatt nach unten wischt, hat gewählt.
  useEffect(() => () => void syncNow(), []);
  if (!ready) return null;
  return (
    <ScrollView contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <Text color="muted">{t('weeklyGoalBody')}</Text>
      <Chips>
        {/* In der Web-App gehen bis zu 14. */}
        {[...CHOICES, ...(goal > 7 ? [goal] : [])].map((n) => (
          <Chip key={n} label={String(n)} spoken={t('perWeek', { n })} on={n === goal} mark="✓" onPress={() => saveWeeklyGoal(n)} />
        ))}
      </Chips>
      <Button label={t('noteDone')} onPress={() => router.back()} />
    </ScrollView>
  );
}
