import { router, Stack } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { absencesOf } from '../../core/ease';
import { ABSENCE_ICON, ABSENCE_NAME, isRunning, rangeText } from '../../features/absence';
import { t } from '../../lib/i18n';
import { fullLibrary, isReady, useApp } from '../../state/store';
import { Button, Empty, Group, IconButton, Row, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';

export default function AbsenceList() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const absences = absencesOf(useApp(fullLibrary));
  const ready = useApp(isReady);
  const open = (id?: string) => router.push({ pathname: '/absence/edit', params: id ? { id } : {} });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerRight: () => (ready ? <IconButton icon="plus" label={t('addAbsence')} color="accentText" onPress={() => open()} /> : null) }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.l, paddingBottom: insets.bottom + space.xl, gap: space.l }}>
        {absences.length > 0 ? (
          <Group>
            {absences.map((a, i) => (
              <Row
                key={a.id || i}
                first={i === 0}
                icon={ABSENCE_ICON[a.mode]}
                quiet={!isRunning(a)}
                title={t(ABSENCE_NAME[a.mode])}
                detail={rangeText(a)}
                right={isRunning(a) ? <Text variant="label" color="accentText">{t('today')}</Text> : undefined}
                onPress={a.id ? () => open(a.id) : undefined}
              />
            ))}
          </Group>
        ) : (
          <>
            <Empty icon="leaf.fill" title={t('noAbsences')} body={t('noAbsencesBody')} />
            {ready && <Button label={t('addAbsence')} icon="plus" onPress={() => open()} />}
          </>
        )}
      </ScrollView>
    </View>
  );
}
