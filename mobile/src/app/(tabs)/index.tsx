import { router } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { entryName, templateExercises } from '../../core/exercises';
import { absenceOn, comebackPlan, dayKey, type ComebackPlan } from '../../core/ease';
import { clock } from '../../core/format';
import { dueMuscles, weekGlow } from '../../core/glow';
import { weeklyGoal } from '../../core/progress';
import { todaysPlan } from '../../core/program';
import { isRun } from '../../core/run';
import { isUnit } from '../../core/sports';
import type { Absence, AbsenceMode, Library, Program, Template, Workout } from '../../core/types';
import { isForgotten, newWorkout, openItems, repeatWorkout, thisWeek, workoutFromTemplate, workoutFromUnit } from '../../core/workout';
import { ABSENCE_COLOR, ABSENCE_ICON, ABSENCE_NAME, dateText, rangeText } from '../../features/absence';
import { askDiscard, finishWorkout } from '../../features/finish';
import { glowNames, GlowFigure } from '../../features/GlowFigure';
import { mobilityText } from '../../features/history';
import { LabView, UnitCard } from '../../features/LabView';
import { launch } from '../../features/launch';
import { LoadingCard } from '../../features/LoadingCard';
import { RunCard, StartRunRow } from '../../features/Movement';
import { RunView } from '../../features/RunView';
import { StarterTemplates } from '../../features/StarterTemplates';
import { begin, exerciseCount, previewTemplate } from '../../features/TemplateRow';
import { SyncProblem } from '../../features/SyncProblem';
import { GoalBar, WeekGlow } from '../../features/WeekGlow';
import { haptic } from '../../lib/haptics';
import { exerciseName, t, type TextKey } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { useRun } from '../../state/run';
import { absenceActions, fullLibrary, getState, isReady, stopComeback, trainingViewOf, updatePrefs, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { SettingsButton } from '../../ui/HeaderTools';
import { Badge, Button, Card, Group, Icon, Row, Tap, Text } from '../../ui/kit';
import { Screen } from '../../ui/Screen';
import { Segments } from '../../ui/Segments';
import { space, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';
import { useNow } from '../../ui/useNow';

/** Wer so oft ohne Vorlage trainiert hat, braucht den Vorschlag nicht mehr. */
const STARTER_WORKOUTS = 5;

export default function TrainingScreen() {
  const library = useApp(fullLibrary);
  const current = useApp((s) => s.current);
  const ready = useApp(isReady);
  const view = useApp(trainingViewOf);

  // Beim App-Start direkt zurück ins laufende Training.
  useEffect(() => {
    const { current: running } = getState();
    // Wohl vergessen zu beenden: Dann fragt die Karte hier, wie es weitergeht.
    if (!launch.resumed && running && !isForgotten(running)) router.push('/workout');
    launch.resumed = true;
  }, []);

  const date = useToday();
  const sick = absenceOn(library, dayKey(date.getTime()))?.mode === 'sick';
  return (
    <Screen title={t('tabTraining')} right={<SettingsButton />}>
      <Segments options={[['gym', t('viewGym')], ['run', t('run')], ['lab', t('viewLab')]]} value={view} onChange={(trainingView) => updatePrefs({ trainingView })} label={t('viewSwitch')} hint={t('viewSwitch')} />
      {view !== 'gym' ? (
        <>
          {ready && <SyncProblem />}
          <RunCard />
          <UnitCard library={library} />
          {current ? <RunningCard workout={current} /> : !ready && <LoadingCard />}
          {ready && (view === 'run' ? <RunView library={library} now={date.getTime()} quiet={sick} /> : <LabView library={library} quiet={sick} />)}
        </>
      ) : <GymView library={library} current={current} ready={ready} date={date} />}
    </Screen>
  );
}

/** Krafttraining und Mobility: Woche, Training von heute, Vorlagen und Programme */
function GymView({ library, current, ready, date }: { library: Library; current: Workout | null; ready: boolean; date: Date }) {
  const today = todaysPlan(library, date);
  const absence = absenceOn(library, dayKey(date.getTime()));
  // Wer krank ist, bekommt kein Training vorgeschlagen. Das Programm wartet.
  const sick = absence?.mode === 'sick';
  const comeback = comebackPlan(library, Date.now());
  // Die Figur steht nur einmal auf der Seite: in der Karte von heute, sonst bei der Woche.
  const showsFigure = today.kind === 'template';
  const active = library.programs.find((x) => x.id === library.profile.activeProgramId);
  // Einen Lauf wiederholt man mit „Laufen“, eine eigene Sportart im „Lab“, nicht mit leeren Sätzen.
  const last = library.workouts.find((w) => !isRun(library, w) && !isUnit(w));

  return (
    <>
      {ready && (showsFigure || current || sick ? <WeekLine library={library} today={date} /> : <WeekGlow library={library} now={date.getTime()} />)}
      {ready && <SyncProblem />}
      <RunCard />
      <UnitCard library={library} />
      {current ? <RunningCard workout={current} /> : !ready ? <LoadingCard /> : (
        <>
          {absence && <AbsenceCard absence={absence} />}
          {comeback && !sick && <ComebackCard library={library} plan={comeback} />}
          {today.kind === 'template' && !sick && <TodayCard library={library} {...today} now={date.getTime()} quiet={!!comeback} />}
          {today.kind === 'rest' && !sick && (
            <Card>
              <Text variant="label" color="accentText">{t('today')}</Text>
              <View style={styles.line}>
                <Icon name="moon.zzz.fill" size={22} color="accentText" />
                <Text variant="title" style={{ flex: 1 }}>{t('restDay')}</Text>
              </View>
              <Text color="muted">{t('restDayBody')}</Text>
            </Card>
          )}
          <View style={{ gap: space.m }}>
            <Button
              label={t('freeWorkout')}
              icon="plus"
              kind={today.kind === 'template' || sick || comeback ? 'secondary' : 'primary'}
              onPress={() => begin(newWorkout())}
            />
            {last && (
              <Button
                label={t('repeatLast')}
                icon="arrow.counterclockwise"
                kind="secondary"
                onPress={() => begin(repeatWorkout(library, last))}
              />
            )}
          </View>
        </>
      )}
      {!current && ready && (
        <View style={{ gap: space.m }}>
          <StartRunRow />
          {!library.templates.length && !sick && library.workouts.length < STARTER_WORKOUTS && <StarterTemplates />}
          <Group>
            <Row first icon="tablecells" title={t('templates')} detail={t('templatesHint')} onPress={() => router.push('/template/list')} />
            <Row icon="calendar" title={t('programs')} detail={active ? t('activeNamed', { name: active.name }) : t('programsHint')} onPress={() => router.push('/program/list')} />
            <Row icon="list.bullet" title={t('exercises')} detail={t('exercisesHint')} onPress={() => router.push('/exercise/list')} />
            {library.workouts.length > 0 && <Row icon="flame.fill" tint="glowHigh" title={t('yourWeeks')} detail={t('yourWeeksHint')} onPress={() => router.push('/progress/weeks')} />}
            <Row icon="leaf.fill" title={t('absences')} detail={t('absencesHint')} onPress={() => router.push('/absence/list')} />
          </Group>
        </View>
      )}
    </>
  );
}

function WeekLine({ library, today }: { library: Library; today: Date }) {
  const { workouts, mobility } = thisWeek(library, today);
  const parts = [
    workouts && (workouts === 1 ? t('workoutCount') : t('workoutsCount', { n: workouts })),
    mobilityText(mobility),
  ].filter(Boolean);
  if (!parts.length) return null;
  const goal = weeklyGoal(library);
  return (
    <View style={styles.line}>
      <GoalBar done={workouts} goal={goal} small />
      <Text color="muted" style={{ flex: 1 }}>{`${t('thisWeek')}: ${parts.join(' · ')}`}</Text>
    </View>
  );
}

/** Mehr Namen würden die Karte überladen, die Figur zeigt alle. */
const SHOWN_MUSCLES = 3;
/** Längere Wörter wie „Unterkörper“ brächen neben der Figur in großer Schrift mitten im Wort um. */
const LONG_WORD = 9;

function TodayCard({ library, program, template, done, now, quiet }: { library: Library; program: Program; template: Template; done: boolean; now: number; quiet: boolean }) {
  // Der Reihe nach steht hier schon das nächste Training, an festen Tagen das von heute.
  const label = done && !program.inOrder ? 'doneToday' : program.inOrder ? 'upNext' : 'today';
  const c = useColors();
  const levels = weekGlow(library, now);
  const finished = done && !program.inOrder;
  // Heute schon trainiert oder der Wiedereinstieg geht vor: Dann lädt die Figur zu nichts mehr ein.
  const due = done || quiet ? [] : dueMuscles(library, template);
  const count = exerciseCount(templateExercises(library, template).length);
  const trained = Object.keys(levels);
  const bigText = useWindowDimensions().fontScale > 1.2;
  const long = template.name.split(/\s+/).some((word) => word.length > LONG_WORD);
  const spoken = [
    t(label), template.name, count,
    due.length > 0 && t('dueToday', { names: glowNames(due).join(', ') }),
    trained.length > 0 && t('trainedThisWeek', { names: glowNames(trained).join(', ') }),
  ].filter(Boolean).join('. ');
  return (
    <Card style={[{ gap: space.l }, !(done || quiet) && { backgroundColor: c.accentSoft }]}>
      {done && program.inOrder && (
        <View style={styles.line}>
          <Icon name="checkmark" color="accentText" />
          <Text color="muted" style={{ flex: 1 }}>{t('doneTodayBody')}</Text>
        </View>
      )}
      <Tap onPress={() => previewTemplate(template)} accessibilityLabel={spoken} accessibilityHint={t('previewHint')} style={bigText ? { gap: space.m } : { flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <View style={{ gap: space.xs, ...(!bigText && { flex: 1 }) }}>
          <Text variant="label" color="accentText">{t(label)}</Text>
          <Text variant={done || long ? 'title' : 'hero'}>{template.name}</Text>
          <Text color="muted">{count}</Text>
          {due.length > 0 && <Text variant="small" color="muted">{t('dueToday', { names: glowNames(due, SHOWN_MUSCLES).join(', ') })}</Text>}
          {finished && <Icon name="checkmark" size={22} color="accentText" />}
        </View>
        {/* Rot: diese Woche trainiert. Grüner Rand: heute dran. */}
        <GlowFigure levels={levels} due={due} height={120} />
      </Tap>
      {!finished && (
        <Button label={t('start')} accessibilityLabel={t('startNamed', { name: template.name })} icon="play.fill" kind={done || quiet ? 'secondary' : 'primary'} onPress={() => begin(workoutFromTemplate(library, template))} />
      )}
    </Card>
  );
}

const END: Record<AbsenceMode, TextKey> = { sick: 'endSick', vacation: 'endAway', travel: 'endAway', deload: 'endDeload' };

/** Was gerade gilt, mit einem Knopf zum Beenden. */
function AbsenceCard({ absence }: { absence: Absence }) {
  const { mode } = absence;
  const open = () => router.push(absence.id ? { pathname: '/absence/edit', params: { id: absence.id } } : '/absence/list');
  return (
    <Card style={{ gap: space.m }}>
      <Tap onPress={open} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <Badge icon={ABSENCE_ICON[mode]} color={ABSENCE_COLOR[mode]} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{t(ABSENCE_NAME[mode])}</Text>
          <Text variant="small" color="muted">{rangeText(absence)}</Text>
        </View>
        <Icon name="chevron.right" size={14} color="muted" />
      </Tap>
      {(mode === 'sick' || mode === 'deload') && <Text color="muted">{t(mode === 'sick' ? 'sickBody' : 'deloadBody')}</Text>}
      <Button
        label={t(END[mode])}
        kind="secondary"
        // Mit Rückfrage: Danach rückt „Starten“ genau an diese Stelle, ein doppelter Tipp träfe es.
        onPress={() => confirm(t('endEntryTitle', { name: t(ABSENCE_NAME[mode]) }), t(absence.from === dayKey(Date.now()) ? 'endEntryToday' : 'endEntryBody'), t(END[mode]), () => {
          haptic.success();
          absenceActions.end();
          void syncNow();
        })}
      />
    </Card>
  );
}

/** Von Claude für den Wiedereinstieg geplant. Nach der letzten Einheit verschwindet die Karte von selbst. */
function ComebackCard({ library, plan: { units, startedAt, at, until, sickSince, doneToday } }: { library: Library; plan: ComebackPlan }) {
  const c = useColors();
  const unit = units[at];
  const name = unit.name || t('comebackUnit', { n: at + 1 });
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color="accentText">{t('comebackByClaude')}</Text>
        <Text variant="hero">{name}</Text>
        <Text color="muted" numberOfLines={3}>{unit.exerciseIds.map((exId) => exerciseName(entryName(library, { exId, sets: [] }))).join(', ')}</Text>
      </View>
      {units.length > 1 && (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={{ flexDirection: 'row', gap: space.xs }}>
            {units.map((_, i) => <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= at ? c.accentText : c.field, opacity: i < at ? 0.5 : 1 }} />)}
          </View>
        </View>
      )}
      <Text variant="small" color="muted">{[units.length > 1 && t('unitOf', { i: at + 1, n: units.length }), until && t('until', { date: dateText(dayKey(until)) })].filter(Boolean).join(' · ')}</Text>
      {(sickSince || doneToday) && <Text variant="small" color="warn">{t(sickSince ? 'comebackSick' : 'comebackRest')}</Text>}
      <Button label={t('start')} accessibilityLabel={t('startNamed', { name })} kind={sickSince || doneToday ? 'secondary' : 'primary'} icon="play.fill" onPress={() => begin(workoutFromUnit(unit))} />
      <Button
        label={t('endComeback')}
        accessibilityLabel={t('endComebackSpoken')}
        kind="quiet"
        onPress={() => confirm(t('endComebackTitle'), t('endComebackBody'), t('endComebackConfirm'), () => {
          haptic.success();
          stopComeback(startedAt);
          void syncNow();
        }, true)}
      />
    </Card>
  );
}

function RunningCard({ workout }: { workout: Workout }) {
  const now = useNow();
  const { run } = useRun();
  if (isForgotten(workout, now)) {
    const items = openItems(workout);
    // Ein offener Lauf wird beim Beenden eingetragen, und sein Ende steht fest.
    const openRun = run?.into?.workoutId === workout.id;
    const [hasData, endKnown] = [items.hasData || openRun, items.endKnown || openRun];
    return (
      <Card style={{ gap: space.l }}>
        <View style={{ gap: space.xs }}>
          <Text variant="label" color="accentText">{workout.templateName ?? t('freeWorkout')}</Text>
          <Text variant="title">{t('forgottenTitle')}</Text>
          <Text color="muted">{t(hasData ? (endKnown ? 'forgottenBody' : 'forgottenGuess') : 'forgottenEmpty', { n: Math.floor((now - workout.startTime) / 3_600_000) })}</Text>
        </View>
        <View style={{ gap: space.m }}>
          {hasData
            ? <Button label={t('finishAndSave')} icon="checkmark" onPress={() => finishWorkout('push')} />
            : <Button label={t('discard')} kind="danger" onPress={() => askDiscard()} />}
          <Button label={t('keepTraining')} kind="secondary" onPress={() => router.push('/workout')} />
        </View>
      </Card>
    );
  }
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color="accentText">{t('running')}</Text>
        <Text variant="hero" style={{ fontVariant: ['tabular-nums'] }}>{clock((now - workout.startTime) / 1000)}</Text>
        <Text color="muted">{workout.templateName ?? t('freeWorkout')}</Text>
      </View>
      <Button label={t('resume')} icon="play.fill" onPress={() => router.push('/workout')} />
    </Card>
  );
}

/** Direkt nach dem Anmelden, bis Übungen und Vorlagen aus dem Konto da sind. */
const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s },
});
