import { Stack } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { intakesOf, stockOf, supplementsOf, timeOf } from '../../core/supplements';
import type { Supplement } from '../../core/types';
import { LoadingCard } from '../../features/LoadingCard';
import { doseText, openSupplement, pausedText, planText, regularityText, stockText, TIME_NAME } from '../../features/supplement';
import { t } from '../../lib/i18n';
import { fullLibrary, langOf, supplementsReady, useApp } from '../../state/store';
import { Button, Empty, Group, IconButton, Row, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

export default function SupplementList() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const ready = useApp(supplementsReady);
  const lang = useApp(langOf);
  const today = dayKey(useToday().getTime());
  const all = supplementsOf(library);
  const active = all.filter((s) => s.state.active);
  const paused = all.filter((s) => !s.state.active);
  const detail = (s: Supplement) => {
    const taken = intakesOf(library, s.id);
    const lines = [
      [doseText(s, lang), planText(s), t(TIME_NAME[timeOf(s)])],
      [regularityText(s, taken, today)],
      [stockText(s, stockOf(s, taken), lang)],
    ];
    return lines.map((parts) => parts.filter(Boolean).join(' · ')).filter(Boolean).join('\n');
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerRight: () => (ready ? <IconButton icon="plus" label={t('addSupplement')} color="accentText" onPress={() => openSupplement()} /> : null) }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.l, paddingBottom: insets.bottom + space.xl, gap: space.xl }}>
        {!ready ? <LoadingCard /> : !all.length ? (
          <>
            <Empty icon="pills.fill" title={t('noSupplements')} body={t('noSupplementsBody')} />
            <Button label={t('addSupplement')} icon="plus" onPress={() => openSupplement()} />
          </>
        ) : (
          <>
            {active.length > 0 && (
              <Group title={t('active')}>
                {active.map((s, i) => <Row key={s.id} first={i === 0} title={s.name} detail={detail(s)} onPress={() => openSupplement(s.id)} />)}
              </Group>
            )}
            {paused.length > 0 && (
              <Group title={t('paused')}>
                {paused.map((s, i) => <Row key={s.id} first={i === 0} title={s.name} detail={pausedText(s)} onPress={() => openSupplement(s.id)} />)}
              </Group>
            )}
          </>
        )}
        <Text variant="small" color="muted">{t('supplementSafety')}</Text>
      </ScrollView>
    </View>
  );
}
