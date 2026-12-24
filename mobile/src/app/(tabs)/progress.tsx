import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { findExercise } from '../../core/exercises';
import { curves, musclesPerWeek, needsDeload, recentWeeks, recordEvents, stuckExercises, weeklyGoal, weekStreak } from '../../core/progress';
import type { Library } from '../../core/types';
import { BodyMap } from '../../features/BodyMap';
import { BodyWeight } from '../../features/BodyWeight';
import { ExerciseLine } from '../../features/ExerciseLine';
import { LoadingCard } from '../../features/LoadingCard';
import { RecordRow } from '../../features/RecordRow';
import { mobilityText } from '../../features/history';
import { shortDate } from '../../features/progress';
import { t } from '../../lib/i18n';
import { fullLibrary, isReady, useApp } from '../../state/store';
import { DevBadge } from '../../ui/DevBadge';
import { Button, Card, Empty, Group, Icon, Row, Tap, Text } from '../../ui/kit';
import { Screen } from '../../ui/Screen';
import { radius, space, TOUCH, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';

const SHOWN = 4;

export default function ProgressScreen() {
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const now = useToday().getTime();
  const data = useMemo(() => {
    const all = curves(library);
    return {
      exercises: all,
      stuck: stuckExercises(library, now, all),
      deload: needsDeload(library, now, all),
      records: recordEvents(library),
      muscles: musclesPerWeek(library, now),
    };
  }, [library, now]);
  if (!ready) return <Screen title={t('tabProgress')} right={<DevBadge />}><LoadingCard /></Screen>;
  if (!library.workouts.length) {
    return (
      <Screen title={t('tabProgress')} right={<DevBadge />}>
        <Empty icon="chart.line.uptrend.xyaxis" title={t('noProgress')} body={t('noProgressBody')} />
        <BodyWeight />
      </Screen>
    );
  }
  const { exercises, stuck, deload, records, muscles } = data;
  const levels = Object.fromEntries(muscles.groups.map((g) => [g.id, g.level]));
  return (
    <Screen title={t('tabProgress')} right={<DevBadge />}>
      <WeekCard library={library} now={now} />
      {deload ? (
        <Hint title={t('deloadTitle')} body={t('deloadHintBody')}>
          <Button label={t('planDeload')} kind="secondary" onPress={() => router.push({ pathname: '/absence/edit', params: { mode: 'deload' } })} />
        </Hint>
      ) : stuck.slice(0, 1).map((x) => (
        <Hint
          key={x.exId}
          title={t('stuckTitle', { name: findExercise(library, x.exId)?.name ?? '', n: x.weeks })}
          body={t('stuckBody', { n: x.workouts })}
          onPress={() => router.push({ pathname: '/progress/[id]', params: { id: x.exId } })}
        />
      ))}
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
      <Group title={t('records')}>
        {records.slice(0, 3).map((r, i) => <RecordRow key={`${r.workoutId}-${r.exId}`} record={r} first={i === 0} />)}
        {records.length > 3 && <Row title={t('allRecords', { n: records.length })} onPress={() => router.push('/progress/records')} />}
        {!records.length && <Row first icon="trophy.fill" quiet title={t('noRecords')} detail={t('noRecordsBody')} />}
      </Group>
    </Screen>
  );
}

function Hint({ title, body, onPress, children }: { title: string; body: string; onPress?: () => void; children?: React.ReactNode }) {
  const content = (
    <Card>
      <View style={styles.line}>
        <Icon name="lightbulb.fill" size={20} color="warn" />
        <Text variant="headline" style={{ flex: 1 }}>{title}</Text>
        {onPress && <Icon name="chevron.right" size={14} color="muted" />}
      </View>
      <Text color="muted">{body}</Text>
      {children}
    </Card>
  );
  return onPress ? <Tap onPress={onPress}>{content}</Tap> : content;
}

const BAR_AREA = 64;
/** Platz für die Zahl über dem höchsten Balken */
const LABEL = 22;

function WeekCard({ library, now }: { library: Library; now: number }) {
  const c = useColors();
  const weeks = recentWeeks(library, now);
  const goal = weeklyGoal(library);
  const streak = weekStreak(library, now);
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
                  <View style={[styles.bar, { height: (w.workouts / highest) * BAR_AREA, backgroundColor: w.workouts >= goal ? c.accent : c.line }]} />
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
      {streak > 0 && (
        <View style={styles.line}>
          <Icon name="flame.fill" size={18} color="warn" />
          <Text style={{ flex: 1 }}>{streak === 1 ? t('streakWeek') : t('streakWeeks', { n: streak })}</Text>
        </View>
      )}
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
