import { router, useIsFocused, useLocalSearchParams, useScrollToTop } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayKey } from '../../core/ease';
import { inHistory, type HistoryArea } from '../../core/run-stats';
import { workoutDomain } from '../../core/exercises';
import { addedWorkout } from '../../core/past';
import { isRun } from '../../core/run';
import type { Library, Workout } from '../../core/types';
import { mobilityOf, workSets } from '../../core/workout';
import { Calendar, type Shown } from '../../features/Calendar';
import { dayText, minutesOf, mobilityText } from '../../features/history';
import { workoutIcon } from '../../features/icons';
import { healthId, healthRows, runDetails, runPart } from '../../features/run';
import { unitDetails } from '../../features/sports';
import { PastUndo } from '../../features/PastUndo';
import { t } from '../../lib/i18n';
import { GUEST } from '../../state/storage';
import { useSteps } from '../../state/steps';
import { fullLibrary, langOf, useApp } from '../../state/store';
import { HeaderTools } from '../../ui/HeaderTools';
import { Badge, Button, Empty, Icon, Tap, Text } from '../../ui/kit';
import { Segments } from '../../ui/Segments';
import { space, useColors } from '../../ui/theme';

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const list = useRef<FlatList<Workout>>(null);
  // Die Typen von expo-router kennen die Rückgabe der Liste noch nicht.
  useScrollToTop(list as unknown as Parameters<typeof useScrollToTop>[0]);
  const focused = useIsFocused();
  const library = useApp(fullLibrary);
  const [chosen, setArea] = useState<HistoryArea>('all');
  const local = useApp((s) => s.localWorkouts);
  const scope = useApp((s) => s.scope);
  const guest = scope === GUEST;
  const edits = useApp((s) => s.edits);
  const pending = new Set(guest ? [] : [...local, ...edits.filter((e) => e.table === 'workouts')].map((w) => w.id));

  // Selbst gewählter Monat oder Tag. Ohne Auswahl steht der Kalender beim neuesten Training.
  const [picked, setPicked] = useState<Shown | null>(null);
  // „Läufe im Kalender“ auf der Laufseite führt hierher. Der Wert ist jedes Mal neu, damit es auch beim zweiten Mal klappt.
  const { runs: asked } = useLocalSearchParams<{ runs?: string }>();
  useEffect(() => {
    if (!asked) return;
    setArea('run');
    setPicked(null);
  }, [asked]);

  // Läufe aus Apple Health stehen dabei, gehören aber nicht zu den gespeicherten Trainings.
  const { runs } = useSteps();
  // Nur für den Abgleich mit Apple Health. Ohne solche Läufe muss die Liste nicht nach jedem Satz neu rechnen.
  const current = useApp((s) => (runs.length ? s.current : null));
  const all = useMemo(() => [...library.workouts, ...healthRows(library, runs, current)].sort((a, b) => b.startTime - a.startTime), [library, runs, current]);
  const domains = new Map(all.map((w) => [w.id, workoutDomain(library, w)]));
  // Angeboten wird nur, was es gibt. Wer nur Kraft trainiert, braucht keinen Filter.
  const areas: [HistoryArea, string][] = [['all', t('areaAll')]];
  if (all.some((w) => inHistory(library, w, domains.get(w.id)!, 'gym'))) areas.push(['gym', t('areaGym')]);
  if ([...domains.values()].some((d) => d !== 'gym')) areas.push(['mobility', t('areaMobility')]);
  if (all.some((w) => inHistory(library, w, domains.get(w.id)!, 'run'))) areas.push(['run', t('run')]);
  const filters = areas.length > 2;
  const area = filters && areas.some(([id]) => id === chosen) ? chosen : 'all';
  const inFilter = all.filter((w) => inHistory(library, w, domains.get(w.id)!, area));
  // Die Liste zeigt den Monat im Kalender oder den gewählten Tag. Ohne Trainings gibt es keinen Kalender.
  const latest = inFilter[0] ?? all[0];
  const shown = latest && (picked ?? { month: dayKey(latest.startTime).slice(0, 7), day: null });
  const inMonth = (month: string) => (w: Workout) => dayKey(w.startTime).startsWith(month);
  const workouts = shown ? inFilter.filter(inMonth(shown.day ?? shown.month)) : [];

  // Ein eben gespeichertes Training soll zu sehen sein, auch ein nachgetragenes aus einem anderen Monat.
  const before = useRef({ scope, local });
  useEffect(() => {
    const last = before.current;
    before.current = { scope, local };
    if (last.scope !== scope) {
      setPicked(null);
      return;
    }
    const added = addedWorkout(last.local, local);
    if (added && inHistory(library, added, workoutDomain(library, added), area)) setPicked({ month: dayKey(added.startTime).slice(0, 7), day: null });
  }, [scope, local, library, area]);

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={list}
        scrollsToTop={focused}
        data={workouts}
        keyExtractor={(w) => w.id}
        contentContainerStyle={{ paddingTop: insets.top + space.l, paddingBottom: insets.bottom + 100, flexGrow: 1 }}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: space.l, gap: space.l }}>
            <View style={styles.header}>
              <Text variant="hero" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>{t('tabHistory')}</Text>
              <HeaderTools />
            </View>
            {filters && <Segments options={areas} value={area} label={t('areaFilter')} hint={t('areaFilter')} onChange={(next) => {
              setArea(next);
              // Der Monat bleibt, wenn es dort auch in diesem Bereich etwas gibt. Sonst geht es zum neuesten Training des Bereichs.
              const stays = picked && all.filter(inMonth(picked.month)).some((w) => inHistory(library, w, domains.get(w.id)!, next));
              setPicked(stays ? { ...picked, day: null } : null);
            }} />}
            {shown && <Calendar library={library} shown={shown} onChange={setPicked} trained={new Set(inFilter.map((w) => dayKey(w.startTime)))} />}
          </View>
        }
        ListEmptyComponent={shown && inFilter.length ? (
          <Text color="muted" style={{ padding: space.l }}>{t(shown.day ? 'noneThatDay' : 'noneThatMonth')}</Text>
        ) : area === 'all' ? <Empty icon="clock.arrow.circlepath" title={t('noHistory')} body={t('noHistoryBody')} /> : (
          <View style={{ padding: space.l, gap: space.m }}>
            <Text color="muted">{t('noneInArea')}</Text>
            <Button label={t('showAll')} kind="secondary" onPress={() => setArea('all')} />
          </View>
        )}
        renderItem={({ item }) => <Item library={library} workout={item} asRun={area === 'run'} pending={pending.has(item.id)} />}
      />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top, left: 0, right: 0 }}><PastUndo /></View>
    </View>
  );
}

function Item({ library, workout, asRun, pending }: {
  library: Library; workout: Workout; pending: boolean;
  /** Unter „Laufen“ zählt auch bei einem gemischten Training nur der Lauf. */
  asRun: boolean;
}) {
  const c = useColors();
  const sets = workSets(library, workout);
  const minutes = minutesOf(workout);
  const lang = useApp(langOf);
  const health = healthId(workout);
  const unit = unitDetails(workout, lang);
  const details = asRun || isRun(library, workout) ? [dayText(workout), ...runDetails(runPart(library, workout), lang)] : unit ? [dayText(workout), ...unit] : [dayText(workout), minutes && `${minutes} ${t('minutesShort')}`, sets && `${sets} ${t(sets === 1 ? 'setsOne' : 'sets')}`, mobilityText(mobilityOf(library, [workout]))];
  return (
    <Tap
      onPress={() => router.push(health ? { pathname: '/run/[id]', params: { id: health } } : { pathname: '/history/[id]', params: { id: workout.id } })}
      style={[styles.item, { borderBottomColor: c.line }]}>
      <Badge icon={asRun ? 'figure.run' : workoutIcon(library, workout)} />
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
  item: {
    flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 64, marginHorizontal: space.l, paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
