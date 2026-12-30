import { router, useIsFocused, useLocalSearchParams, useScrollToTop } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { inHistory, type HistoryArea } from '../../core/run-stats';
import { workoutDomain } from '../../core/exercises';
import { isRun, isRunEntry } from '../../core/run';
import type { Library, Workout } from '../../core/types';
import { mobilityOf, workSets } from '../../core/workout';
import { Calendar, type Shown } from '../../features/Calendar';
import { dayText, minutesOf, mobilityText, monthText } from '../../features/history';
import { workoutIcon } from '../../features/icons';
import { healthId, healthRows, runDetails } from '../../features/run';
import { PastUndo } from '../../features/PastUndo';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { GUEST } from '../../state/storage';
import { useSteps } from '../../state/steps';
import { fullLibrary, langOf, useApp } from '../../state/store';
import { HeaderTools } from '../../ui/HeaderTools';
import { Badge, Button, Empty, Icon, IconButton, Tap, Text } from '../../ui/kit';
import { Segments } from '../../ui/Segments';
import { space, useColors } from '../../ui/theme';

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const list = useRef<SectionList<Workout, { title: string; data: Workout[] }>>(null);
  // Die Typen von expo-router kennen die Rückgabe der Liste noch nicht.
  useScrollToTop(list as unknown as Parameters<typeof useScrollToTop>[0]);
  const focused = useIsFocused();
  const library = useApp(fullLibrary);
  const [chosen, setArea] = useState<HistoryArea>('all');
  const local = useApp((s) => s.localWorkouts);
  const guest = useApp((s) => s.scope === GUEST);
  const edits = useApp((s) => s.edits);
  const pending = new Set(guest ? [] : [...local, ...edits.filter((e) => e.table === 'workouts')].map((w) => w.id));

  // Läufe aus Apple Health stehen dabei, gehören aber nicht zu den gespeicherten Trainings.
  const { runs } = useSteps();
  const current = useApp((s) => s.current);
  const all = useMemo(() => [...library.workouts, ...healthRows(library, runs, current)].sort((a, b) => b.startTime - a.startTime), [library, runs, current]);
  const domains = new Map(all.map((w) => [w.id, workoutDomain(library, w)]));
  // Angeboten wird nur, was es gibt. Wer nur Kraft trainiert, braucht keinen Filter.
  const areas: [HistoryArea, string][] = [['all', t('areaAll')]];
  if (all.some((w) => inHistory(library, w, domains.get(w.id)!, 'gym'))) areas.push(['gym', t('areaGym')]);
  if ([...domains.values()].some((d) => d !== 'gym')) areas.push(['mobility', t('areaMobility')]);
  if (all.some((w) => w.exercises.some((e) => isRunEntry(library, e)))) areas.push(['run', t('run')]);
  const filters = areas.length > 2;
  const area = filters && areas.some(([id]) => id === chosen) ? chosen : 'all';
  const inFilter = all.filter((w) => inHistory(library, w, domains.get(w.id)!, area));
  // Mit Kalender zeigt die Liste nur den Monat oder den gewählten Tag.
  const [calendar, setCalendar] = useState<Shown | null>(null);
  // „Alle Läufe“ auf der Laufseite führt hierher. Der Wert ist jedes Mal neu, damit es auch beim zweiten Mal klappt.
  const { runs: asked } = useLocalSearchParams<{ runs?: string }>();
  useEffect(() => {
    if (!asked) return;
    setArea('run');
    setCalendar(null);
  }, [asked]);
  const workouts = calendar ? inFilter.filter((w) => dayKey(w.startTime).startsWith(calendar.day ?? calendar.month)) : inFilter;
  const toggle = () => {
    haptic.tap();
    setCalendar(calendar ? null : { month: dayKey((inFilter[0] ?? all[0]).startTime).slice(0, 7), day: null });
  };

  const sections: { title: string; data: Workout[] }[] = [];
  for (const w of workouts) {
    const title = monthText(w);
    if (sections.at(-1)?.title !== title) sections.push({ title, data: [] });
    sections.at(-1)!.data.push(w);
  }

  return (
    <View style={{ flex: 1 }}>
      <SectionList
        ref={list}
        scrollsToTop={focused}
        sections={sections}
        keyExtractor={(w) => w.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingTop: insets.top + space.l, paddingBottom: insets.bottom + 100, flexGrow: 1 }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: space.l, gap: space.l }}>
            <View style={styles.header}>
              <Text variant="hero" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{t('tabHistory')}</Text>
              <HeaderTools>
                {(all.length > 0 || calendar) && (
                  <IconButton icon={calendar ? 'list.bullet' : 'calendar'} label={t(calendar ? 'hideCalendar' : 'showCalendar')} color="accentText" size={21} onPress={toggle} />
                )}
              </HeaderTools>
            </View>
            {filters && <Segments options={areas} value={area} label={t('areaFilter')} hint={t('areaFilter')} onChange={(next) => {
              setArea(next);
              // Am gewählten Tag gibt es in diesem Bereich vielleicht nichts.
              if (calendar) setCalendar({ ...calendar, day: null });
            }} />}
            {calendar && <Calendar library={library} shown={calendar} onChange={setCalendar} trained={new Set(inFilter.map((w) => dayKey(w.startTime)))} />}
          </View>
        }
        ListEmptyComponent={calendar && inFilter.length ? (
          <Text color="muted" style={{ padding: space.l }}>{t(calendar.day ? 'noneThatDay' : 'noneThatMonth')}</Text>
        ) : area === 'all' ? <Empty icon="clock.arrow.circlepath" title={t('noHistory')} body={t('noHistoryBody')} /> : (
          <View style={{ padding: space.l, gap: space.m }}>
            <Text color="muted">{t('noneInArea')}</Text>
            <Button label={t('showAll')} kind="secondary" onPress={() => setArea('all')} />
          </View>
        )}
        renderSectionHeader={({ section }) => (calendar ? null :
          <Text variant="label" color="muted" accessibilityRole="header" style={styles.month}>{section.title}</Text>
        )}
        renderItem={({ item }) => <Item library={library} workout={item} pending={pending.has(item.id)} />}
      />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top, left: 0, right: 0 }}><PastUndo /></View>
    </View>
  );
}

function Item({ library, workout, pending }: { library: Library; workout: Workout; pending: boolean }) {
  const c = useColors();
  const sets = workSets(library, workout);
  const minutes = minutesOf(workout);
  const lang = useApp(langOf);
  const health = healthId(workout);
  const details = isRun(library, workout) ? [dayText(workout), ...runDetails(workout, lang)] : [dayText(workout), minutes && `${minutes} ${t('minutesShort')}`, sets && `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')}`, mobilityText(mobilityOf(library, [workout]))];
  return (
    <Tap
      onPress={() => router.push(health ? { pathname: '/run/[id]', params: { id: health } } : { pathname: '/history/[id]', params: { id: workout.id } })}
      style={[styles.item, { borderBottomColor: c.line }]}>
      <Badge icon={workoutIcon(library, workout)} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline">{workout.templateName ?? t('freeWorkout')}</Text>
        <Text variant="small" color="muted">{details.filter(Boolean).join(' · ')}</Text>
        {health && <Text variant="small" color="muted">{t('runFromHealth')}</Text>}
        {pending && <Text variant="small" color="warn">{t('notUploaded')}</Text>}
      </View>
      <Icon name="chevron.right" size={14} color="muted" />
    </Tap>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  month: { paddingHorizontal: space.l, paddingTop: space.xl, paddingBottom: space.s },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 64, marginHorizontal: space.l, paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
