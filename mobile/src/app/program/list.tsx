import { router, Stack } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { daysOf } from '../../core/program';
import type { Library, Program } from '../../core/types';
import { shortDay } from '../../features/history';
import { t } from '../../lib/i18n';
import { fullLibrary, isReady, useApp } from '../../state/store';
import { Button, Empty, Group, IconButton, Row, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';

/** „Mo Push · Mi Pull“ oder „Push, Pull, Beine“ */
function unitsText(library: Library, program: Program): string {
  const name = (id: string) => library.templates.find((x) => x.id === id)?.name ?? t('templateDeleted');
  const units = daysOf(program).flatMap((id, day) => (id ? [program.inOrder ? name(id) : `${shortDay(day)} ${name(id)}`] : []));
  return units.join(program.inOrder ? ', ' : ' · ');
}

export default function ProgramList() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const open = (id?: string) => router.push({ pathname: '/program/edit', params: id ? { id } : {} });

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ headerRight: () => (ready ? <IconButton icon="plus" label={t('newProgram')} color="accentText" onPress={() => open()} /> : null) }} />
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.l, paddingBottom: insets.bottom + space.xl, gap: space.l }}>
        {library.programs.length > 0 ? (
          <Group>
            {library.programs.map((x, i) => {
              const active = x.id === library.profile.activeProgramId;
              return (
                <Row
                  key={x.id}
                  first={i === 0}
                  icon="calendar"
                  quiet={!active}
                  title={x.name}
                  detail={unitsText(library, x)}
                  right={active ? <Text variant="label" color="accentText">{t('active')}</Text> : undefined}
                  onPress={() => open(x.id)}
                />
              );
            })}
          </Group>
        ) : (
          <>
            <Empty icon="calendar" title={t('noPrograms')} body={t('noProgramsBody')} />
            {ready && <Button label={t('newProgram')} icon="plus" onPress={() => open()} />}
          </>
        )}
        {ready && <Button label={t('insertShared')} icon="square.and.arrow.down.fill" kind="plain" onPress={() => router.push('/template/import')} />}
      </ScrollView>
    </View>
  );
}
