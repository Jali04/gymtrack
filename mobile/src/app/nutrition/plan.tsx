import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { mealPlanOf } from '../../core/nutrition';
import { t } from '../../lib/i18n';
import { fullLibrary, useApp } from '../../state/store';
import { Card, Text } from '../../ui/kit';
import { space } from '../../ui/theme';

/** Der Ernährungsplan ist freier Text. Hier lässt er sich nur lesen. */
export default function Plan() {
  const insets = useSafeAreaInsets();
  const plan = useApp((s) => mealPlanOf(fullLibrary(s)));
  if (!plan) return null;
  return (
    <ScrollView contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xl, gap: space.l }}>
      {!!plan.name && <Text variant="title">{plan.name}</Text>}
      <Card><Text selectable style={{ lineHeight: 25 }}>{plan.content.trim()}</Text></Card>
      <Text variant="small" color="muted">{t('mealPlanHint')}</Text>
    </ScrollView>
  );
}
