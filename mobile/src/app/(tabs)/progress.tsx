import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Lang } from '../../core/format';
import { MUSCLE_GROUPS } from '../../core/muscle-data';
import { findExercise } from '../../core/exercises';
import { curves, musclesPerWeek, needsDeload, neglectedMuscle, recentWeeks, recordEvents, stuckExercises, weeklyGoal, type Neglected, type Stuck } from '../../core/progress';
import type { Library } from '../../core/types';
import { filmWeeks } from '../../core/weeks';
import { BodyMap } from '../../features/BodyMap';
import { BodyWeight } from '../../features/BodyWeight';
import { ExerciseLine } from '../../features/ExerciseLine';
import { LoadingCard } from '../../features/LoadingCard';
import { RecordRow } from '../../features/RecordRow';
import { mobilityText } from '../../features/history';
import { muscleName } from '../../features/exercise-text';
import { setsText, shortDate } from '../../features/progress';
import { weeksText } from '../../features/WeekFilm';
import { exerciseName, t } from '../../lib/i18n';
import { fullLibrary, hideHint, isReady, langOf, useApp } from '../../state/store';
import { Button, Card, Empty, Group, Icon, Row, Tap, Text } from '../../ui/kit';
import { Column } from '../../ui/motion';
import { Screen } from '../../ui/Screen';
import { radius, space, TOUCH, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

const SHOWN = 4;
const HIDE_MS = 28 * 86_400_000;

export default function ProgressScreen() {
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const lang = useApp(langOf);
  const hidden = useApp((s) => s.hints);
  // Nach dem Ausblenden rückt nicht gleich der nächste Hinweis nach.
  const [quiet, setQuiet] = useState(false);
  const now = useToday().getTime();
  const data = useMemo(() => {
    const all = curves(library);
    const muscles = musclesPerWeek(library, now);
    return {
      exercises: all,
      stuck: stuckExercises(library, now, all),
      deload: needsDeload(library, now, all),
      records: recordEvents(library),
      muscles,
      neglected: neglectedMuscle(library, now, muscles),
    };
  }, [library, now]);
  if (!ready) return <Screen title={t('tabProgress')}><LoadingCard /></Screen>;
  if (!library.workouts.length) {
    return (
      <Screen title={t('tabProgress')}>
        <Empty icon="chart.line.uptrend.xyaxis" title={t('noProgress')} body={t('noProgressBody')} />
        <BodyWeight />
        <PhotosRow />
      </Screen>
    );
  }
  const { exercises, records, muscles } = data;
  const hint = quiet ? undefined : hintsFor(library, lang, data).find((x) => (hidden[x.key] ?? 0) <= now);
  const levels = Object.fromEntries(muscles.groups.map((g) => [g.id, g.level]));
  return (
    <Screen title={t('tabProgress')}>
      <WeekCard library={library} now={now} />
      {hint && (
        <Hint key={hint.key} title={hint.title} body={hint.body}
          onHide={() => {
            hideHint(hint.key, now + HIDE_MS);
            setQuiet(true);
          }}>
          <Button label={hint.action} kind="secondary" onPress={hint.onPress} />
        </Hint>
      )}
      {exercises.length > 0 && (
        <Group title={t('yourExercises')}>
          {exercises.slice(0, SHOWN).map((x, i) => <ExerciseLine key={x.exId} library={library} curve={x} first={i === 0} />)}
          {exercises.length > SHOWN && <Row title={t('allExercises', { n: exercises.length })} onPress={() => router.push('/progress/list')} />}
        </Group>
      )}
      {muscles.groups.some((g) => g.sets > 0) && (
        <Group title={t('musclesWeek')}>
          <View style={{ padding: space.l, gap: space.m }}>
            <BodyMap levels={levels} />
            <Text variant="small" color="muted">{muscles.weeks ? t('musclesAverage', { n: muscles.weeks }) : t('musclesThisWeek')}</Text>
          </View>
          <Row title={t('allMuscles')} onPress={() => router.push('/progress/muscles')} />
        </Group>
      )}
      <BodyWeight />
      <PhotosRow />
      <Group title={t('records')}>
        {records.slice(0, 3).map((r, i) => <RecordRow key={`${r.workoutId}-${r.exId}`} record={r} first={i === 0} />)}
        {records.length > 3 && <Row title={t('allRecords', { n: records.length })} onPress={() => router.push('/progress/records')} />}
        {!records.length && <Row first icon="trophy.fill" quiet title={t('noRecords')} detail={t('noRecordsBody')} />}
      </Group>
    </Screen>
  );
}

const PhotosRow = () => (
  <Group>
    <Row first icon="photo.on.rectangle" title={t('progressPhotos')} detail={t('progressPhotosHint')} onPress={() => router.push('/photos')} />
  </Group>
);

/** Höchstens einer: zuerst eine leichtere Woche, dann Stillstand, dann ein vergessener Muskel. */
function hintsFor(library: Library, lang: Lang, { deload, stuck, neglected }: { deload: boolean; stuck: Stuck[]; neglected: Neglected | null }) {
  const muscle = (id: string) => muscleName(MUSCLE_GROUPS.find((g) => g.id === id)!);
  return [
    ...(deload ? [{
      key: 'deload', title: t('deloadTitle'), body: t('deloadHintBody'), action: t('planDeload'),
      onPress: () => router.push({ pathname: '/absence/edit', params: { mode: 'deload' } }),
    }] : []),
    ...stuck.map((x) => ({
      key: `stuck:${x.exId}`, title: t('stuckTitle', { name: exerciseName(findExercise(library, x.exId)?.name ?? ''), n: x.weeks }), body: t('stuckBody', { n: x.workouts }), action: t('showCurve'),
      onPress: () => router.push({ pathname: '/progress/[id]', params: { id: x.exId } }),
    })),
    ...(neglected ? [{
      key: `muscle:${neglected.id}`, title: t('neglectedTitle', { name: muscle(neglected.id) }),
      body: t('neglectedBody', { sets: setsText(neglected.sets, lang), most: muscle(neglected.most.id), mostSets: setsText(neglected.most.sets, lang) }), action: t('allMuscles'),
      onPress: () => router.push('/progress/muscles'),
    }] : []),
  ];
}

function Hint({ title, body, onHide, children }: { title: string; body: string; onHide: () => void; children: React.ReactNode }) {
  return (
    <Card>
      <View style={styles.line}>
        <Icon name="lightbulb.fill" size={20} color="warn" />
        <Text variant="headline" style={{ flex: 1 }}>{title}</Text>
      </View>
      <Text color="muted">{body}</Text>
      {children}
      <Button kind="plain" label={t('hideHint')} onPress={onHide} />
    </Card>
  );
}

const BAR_AREA = 64;
/** Platz für die Zahl über dem höchsten Balken */
const LABEL = 22;

function WeekCard({ library, now }: { library: Library; now: number }) {
  const c = useColors();
  const weeks = recentWeeks(library, now);
  const goal = weeklyGoal(library);
  const trained = useMemo(() => weeksText(filmWeeks(library, now)), [library, now]);
  const week = weeks[weeks.length - 1];
  const highest = Math.max(goal, ...weeks.map((w) => w.workouts));
  const details = [week.sets && `${week.sets} ${t(week.sets === 1 ? 'setsOne' : 'sets')}`, mobilityText(week.mobility)].filter(Boolean);
  const spoken = weeks.map((w) => `${t('weekOf', { date: shortDate(w.start) })}: ${w.workouts}${w.paused ? `, ${t('weekPaused')}` : ''}`).join('. ');
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color="accentText">{t('thisWeek')}</Text>
        <View style={styles.line}>
          <Text variant="title" style={{ flexShrink: 1 }}>{t('goalOf', { n: week.workouts, goal })}</Text>
          {week.workouts >= goal && <View accessible accessibilityLabel={t('goalReached')}><Icon name="checkmark" size={18} color="accentText" /></View>}
        </View>
        {details.length > 0 && <Text color="muted">{details.join(' · ')}</Text>}
      </View>
      <View accessible accessibilityLabel={`${t('weeksShown')}, ${t('goalLine', { goal })}. ${spoken}`} style={{ gap: space.xs }}>
        <View style={{ height: BAR_AREA + LABEL, flexDirection: 'row', alignItems: 'flex-end', gap: space.s }}>
          <View style={[styles.goal, { bottom: (goal / highest) * BAR_AREA, borderColor: c.muted }]} />
          {weeks.map((w) => (
            <View key={w.start} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
              {w.workouts > 0 ? (
                <>
                  <Text variant="label" maxFontSizeMultiplier={1.2} style={{ backgroundColor: c.card, paddingHorizontal: 4 }}>{w.workouts}</Text>
                  <Column height={(w.workouts / highest) * BAR_AREA} style={[styles.bar, { backgroundColor: w.workouts >= goal ? c.accent : c.line }]} />
                </>
              ) : w.paused ? <Icon name="leaf.fill" size={14} color="muted" /> : <View style={[styles.none, { backgroundColor: c.line }]} />}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s }}>
          <Text variant="small" color="muted" style={{ flexShrink: 1 }}>{shortDate(weeks[0].start)}</Text>
          <Text variant="small" color="muted" style={{ flexShrink: 1 }}>{t('goalLine', { goal })}</Text>
          <Text variant="small" color="muted" style={{ flexShrink: 1 }}>{t('thisWeek')}</Text>
        </View>
      </View>
      <Tap onPress={() => router.push('/progress/weeks')} style={[styles.line, { minHeight: TOUCH }]}>
        <Icon name="flame.fill" size={18} color="glowHigh" />
        <Text style={{ flex: 1 }}>{trained ?? t('yourWeeks')}</Text>
        <Icon name="chevron.right" size={14} color="muted" />
      </Tap>
      <Tap onPress={() => router.push('/progress/goal')} style={[styles.line, styles.change]}>
        <Text variant="label" color="accentText">{t('changeGoal')}</Text>
        <Icon name="chevron.right" size={12} color="accentText" />
      </Tap>
    </Card>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  change: { alignSelf: 'flex-start', minHeight: TOUCH, marginVertical: -space.s },
  goal: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderStyle: 'dashed' },
  bar: { alignSelf: 'stretch', borderRadius: radius.field / 2, borderCurve: 'continuous' },
  none: { alignSelf: 'stretch', height: 3, borderRadius: 2 },
});
