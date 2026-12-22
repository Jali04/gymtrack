import { router } from 'expo-router';
import { SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Workout } from '../../core/types';
import { dayText, minutesOf, monthText } from '../../features/history';
import { t } from '../../lib/i18n';
import { GUEST } from '../../state/storage';
import { fullLibrary, useApp } from '../../state/store';
import { DevBadge } from '../../ui/DevBadge';
import { Empty, Icon, Tap, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const workouts = useApp(fullLibrary).workouts;
  const local = useApp((s) => s.localWorkouts);
  const guest = useApp((s) => s.scope === GUEST);
  const pending = new Set(guest ? [] : local.map((w) => w.id));

  const sections: { title: string; data: Workout[] }[] = [];
  for (const w of workouts) {
    const title = monthText(w);
    if (sections.at(-1)?.title !== title) sections.push({ title, data: [] });
    sections.at(-1)!.data.push(w);
  }

  return (
    <SectionList
      sections={sections}
      keyExtractor={(w) => w.id}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{ paddingTop: insets.top + space.l, paddingBottom: insets.bottom + 100, flexGrow: 1 }}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text variant="hero" accessibilityRole="header">{t('tabHistory')}</Text>
          <DevBadge />
        </View>
      }
      ListEmptyComponent={<Empty title={t('noHistory')} body={t('noHistoryBody')} />}
      renderSectionHeader={({ section }) => (
        <Text variant="label" color="muted" accessibilityRole="header" style={styles.month}>{section.title}</Text>
      )}
      renderItem={({ item }) => <Item workout={item} pending={pending.has(item.id)} />}
    />
  );
}

function Item({ workout, pending }: { workout: Workout; pending: boolean }) {
  const c = useColors();
  const sets = workout.exercises.reduce((n, e) => n + e.sets.filter((s) => s.type !== 'W').length, 0);
  const minutes = minutesOf(workout);
  const details = [dayText(workout), minutes && `${minutes} ${t('minutesShort')}`, sets && `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')}`];
  return (
    <Tap
      onPress={() => router.push({ pathname: '/history/[id]', params: { id: workout.id } })}
      style={[styles.item, { borderBottomColor: c.line }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{workout.templateName ?? t('freeWorkout')}</Text>
        <Text variant="small" color="muted">{details.filter(Boolean).join(' · ')}</Text>
        {pending && <Text variant="small" color="warn">{t('notUploaded')}</Text>}
      </View>
      <Icon name="chevron.right" size={14} color="muted" />
    </Tap>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: space.l },
  month: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.s },
  item: {
    flexDirection: 'row', alignItems: 'center', minHeight: 64, marginHorizontal: space.l, paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
