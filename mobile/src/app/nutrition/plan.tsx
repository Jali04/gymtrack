import { router, Stack } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { mealPlansOf } from '../../core/nutrition';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { fullLibrary, saveMealPlan, useApp } from '../../state/store';
import { Card, Group, Row, Tap, Text } from '../../ui/kit';
import { space, TOUCH } from '../../ui/theme';

/** Der Ernährungsplan ist freier Text. Es gilt immer einer, weitere kommen aus der Web-App oder einer Sicherung. */
export default function Plan() {
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const [plan, ...others] = mealPlansOf(library);
  if (!plan) return null;
  return (
    <ScrollView contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xl, gap: space.l }}>
      <Stack.Screen options={{
        headerRight: () => (
          <Tap onPress={() => router.push('/nutrition/plan-edit')} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
            <Text color="accentText">{t('edit')}</Text>
          </Tap>
        ),
      }} />
      {!!plan.name && <Text variant="title">{plan.name}</Text>}
      <Card><Text selectable style={{ lineHeight: 25 }}>{plan.content.trim()}</Text></Card>
      {others.length > 0 && (
        <View style={{ gap: space.s }}>
          <Group title={t('otherPlans')}>
            {others.map((x, i) => (
              <Row
                key={x.id}
                first={i === 0}
                title={x.name}
                detail={x.content.trim().split('\n')[0].slice(0, 80)}
                onPress={() => {
                  haptic.success();
                  saveMealPlan(x, x.content);
                  syncSoon();
                }}
              />
            ))}
          </Group>
          <Text variant="small" color="muted" style={{ marginHorizontal: space.l }}>{t('usePlanHint')}</Text>
        </View>
      )}
    </ScrollView>
  );
}
