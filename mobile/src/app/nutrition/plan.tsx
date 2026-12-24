import { router, Stack } from 'expo-router';
import { useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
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
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const [plan, ...others] = mealPlansOf(library);
  if (!plan) return null;
  return (
    <ScrollView ref={page} contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xl, gap: space.l }}>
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
        <Group title={t('otherPlans')}>
          {others.map((x, i) => (
            <Row
              key={x.id}
              first={i === 0}
              title={x.name}
              detail={x.content.trim().split('\n')[0].slice(0, 80)}
              right={<Text variant="headline" color="accentText">{t('usePlan')}</Text>}
              onPress={() => {
                haptic.success();
                saveMealPlan(x, x.content);
                syncSoon();
                page.current?.scrollTo({ y: 0 });
                AccessibilityInfo.announceForAccessibility(t('planUsed', { name: x.name }));
              }}
            />
          ))}
        </Group>
      )}
    </ScrollView>
  );
}
