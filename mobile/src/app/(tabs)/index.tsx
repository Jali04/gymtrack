import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { entryName, inArea, templateDomain, templateExercises, type Area } from '../../core/exercises';
import { absenceOn, comebackPlan, dayKey, type ComebackPlan } from '../../core/ease';
import { clock } from '../../core/format';
import { weeklyGoal } from '../../core/progress';
import { todaysPlan } from '../../core/program';
import type { Absence, AbsenceMode, Library, Program, Template, Workout } from '../../core/types';
import { isForgotten, newWorkout, openItems, repeatWorkout, thisWeek, workoutFromTemplate, workoutFromUnit } from '../../core/workout';
import { ABSENCE_COLOR, ABSENCE_ICON, ABSENCE_NAME, dateText, rangeText } from '../../features/absence';
import { askDiscard, finishWorkout } from '../../features/finish';
import { mobilityText } from '../../features/history';
import { launch } from '../../features/launch';
import { LoadingCard } from '../../features/LoadingCard';
import { StarterTemplates } from '../../features/StarterTemplates';
import { templateIcon } from '../../features/icons';
import { editTemplate, templateMenu } from '../../features/template-menu';
import { SyncProblem } from '../../features/SyncProblem';
import { haptic } from '../../lib/haptics';
import { exerciseName, t, type TextKey } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { GUEST } from '../../state/storage';
import { absenceActions, fullLibrary, getState, isReady, stopComeback, useApp, workoutActions } from '../../state/store';
import { AreaFilter } from '../../ui/AreaFilter';
import { DevBadge } from '../../ui/DevBadge';
import { confirm } from '../../ui/dialogs';
import { Badge, Button, Card, Group, Icon, IconButton, Row, Tap, Text } from '../../ui/kit';
import { Screen } from '../../ui/Screen';
import { space, TOUCH, useColors } from '../../ui/theme';
import { useToday } from '../../ui/useToday';
import { useNow } from '../../ui/useNow';

function begin(workout: Workout) {
  haptic.press();
  if (workoutActions.start(workout)) router.push('/workout');
}

const count = (n: number) => (n === 1 ? t('exerciseCount') : t('exercisesCount', { n }));

const preview = (template: Template) => router.push({ pathname: '/template/[id]', params: { id: template.id } });

/** Wer so oft ohne Vorlage trainiert hat, braucht den Vorschlag nicht mehr. */
const STARTER_WORKOUTS = 5;

export default function TrainingScreen() {
  const library = useApp(fullLibrary);
  const current = useApp((s) => s.current);
  const ready = useApp(isReady);
  const guest = useApp((s) => s.scope === GUEST);

  // Beim App-Start direkt zurück ins laufende Training.
  useEffect(() => {
    const { current: running } = getState();
    // Wohl vergessen zu beenden: Dann fragt die Karte hier, wie es weitergeht.
    if (!launch.resumed && running && !isForgotten(running)) router.push('/workout');
    launch.resumed = true;
  }, []);

  const [chosen, setArea] = useState<Area>('all');
  const date = useToday();
  const today = todaysPlan(library, date);
  const absence = absenceOn(library, dayKey(date.getTime()));
  // Wer krank ist, bekommt kein Training vorgeschlagen. Das Programm wartet.
  const sick = absence?.mode === 'sick';
  const comeback = comebackPlan(library, Date.now());
  const active = library.programs.find((x) => x.id === library.profile.activeProgramId);
  const others = library.templates
    .filter((x) => x.type === 'training' && !(today.kind === 'template' && !sick && x.id === today.template.id))
    .map((template) => ({ template, domain: templateDomain(library, template) }));
  // Den Filter gibt es nur, wenn es auch etwas zu trennen gibt.
  const filters = new Set(others.map((x) => x.domain)).size > 1;
  const area = filters ? chosen : 'all';
  const templates = others.filter((x) => inArea(x.domain, area)).map((x) => x.template);
  const last = library.workouts[0];
  const create = () => {
    // Sonst könnte der Filter die neue Vorlage gleich wieder verstecken.
    setArea('all');
    editTemplate();
  };

  return (
    <Screen title={t('tabTraining')} right={<DevBadge />}>
      {ready && <WeekLine library={library} today={date} />}
      {ready && <SyncProblem />}
      {current ? <RunningCard workout={current} /> : !ready ? <LoadingCard /> : (
        <>
          {absence && <AbsenceCard absence={absence} />}
          {comeback && !sick && <ComebackCard library={library} plan={comeback} />}
          {today.kind === 'template' && !sick && <TodayCard library={library} {...today} quiet={!!comeback} />}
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
          {filters && <AreaFilter value={area} onChange={setArea} />}
          {!library.templates.length && !sick && library.workouts.length < STARTER_WORKOUTS && <StarterTemplates />}
          <Group title={t('templates')} right={others.length > 0 && <IconButton icon="plus" label={t('newTemplate')} color="accentText" onPress={create} />}>
            {templates.map((x, i) => <TemplateRow key={x.id} library={library} template={x} first={i === 0} />)}
            {!others.length && (
              <Row first icon="plus" title={t('newTemplate')} detail={library.templates.length ? undefined : t(guest ? 'noTemplates' : 'noTemplatesAccount')} onPress={create} />
            )}
          </Group>
          <Group>
            <Row first icon="list.bullet" title={t('exercises')} detail={t('exercisesHint')} onPress={() => router.push('/exercise/list')} />
            <Row icon="calendar" title={t('programs')} detail={active ? t('activeNamed', { name: active.name }) : t('programsHint')} onPress={() => router.push('/program/list')} />
            <Row icon="leaf.fill" title={t('absences')} detail={t('absencesHint')} onPress={() => router.push('/absence/list')} />
          </Group>
        </View>
      )}
    </Screen>
  );
}

function WeekLine({ library, today }: { library: Library; today: Date }) {
  const c = useColors();
  const { workouts, mobility } = thisWeek(library, today);
  const parts = [
    workouts && (workouts === 1 ? t('workoutCount') : t('workoutsCount', { n: workouts })),
    mobilityText(mobility),
  ].filter(Boolean);
  if (!parts.length) return null;
  const goal = weeklyGoal(library);
  return (
    <View style={styles.line}>
      <View accessible accessibilityLabel={t('goalOf', { n: workouts, goal })} style={styles.dots}>
        {Array.from({ length: goal }, (_, i) => (
          <View key={i} style={[styles.dot, i < workouts ? { backgroundColor: c.accentText } : { borderWidth: 1.5, borderColor: c.muted }]} />
        ))}
      </View>
      <Text color="muted" style={{ flex: 1 }}>{`${t('thisWeek')}: ${parts.join(' · ')}`}</Text>
    </View>
  );
}

/** Antippen zeigt die Übungen, „Starten“ daneben legt sofort los. */
function TemplateRow({ library, template, first }: { library: Library; template: Template; first: boolean }) {
  const c = useColors();
  const exercises = templateExercises(library, template).length;
  return (
    <View style={[styles.template, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Tap
        onPress={() => preview(template)}
        onLongPress={() => templateMenu(template)}
        accessibilityHint={t('previewHint')}
        accessibilityActions={[{ name: 'longpress', label: t('more') }]}
        onAccessibilityAction={() => templateMenu(template)}
        style={styles.templateName}>
        <Badge icon={templateIcon(library, template)} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text>{template.name}</Text>
          <Text variant="small" color="muted">{count(exercises)}</Text>
        </View>
      </Tap>
      {exercises > 0 && <Tap
        onPress={() => begin(workoutFromTemplate(library, template))}
        accessibilityLabel={t('startNamed', { name: template.name })}
        style={styles.templateStart}>
        <Text variant="headline" color="accentText">{t('start')}</Text>
      </Tap>}
    </View>
  );
}

function TodayCard({ library, program, template, done, quiet }: { library: Library; program: Program; template: Template; done: boolean; quiet: boolean }) {
  // Der Reihe nach steht hier schon das nächste Training, an festen Tagen das von heute.
  const label = done && !program.inOrder ? 'doneToday' : program.inOrder ? 'upNext' : 'today';
  const c = useColors();
  return (
    <Card style={[{ gap: space.l }, !(done || quiet) && { backgroundColor: c.accentSoft }]}>
      {done && program.inOrder && (
        <View style={styles.line}>
          <Icon name="checkmark" color="accentText" />
          <Text color="muted" style={{ flex: 1 }}>{t('doneTodayBody')}</Text>
        </View>
      )}
      <Tap onPress={() => preview(template)} accessibilityHint={t('previewHint')} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <View style={{ flex: 1, gap: space.xs }}>
          <Text variant="label" color="accentText">{t(label)}</Text>
          <Text variant={done ? 'title' : 'hero'}>{template.name}</Text>
          <Text color="muted">{count(templateExercises(library, template).length)}</Text>
        </View>
        <Icon name={done && !program.inOrder ? 'checkmark' : 'chevron.right'} size={done && !program.inOrder ? 22 : 14} color={done && !program.inOrder ? 'accentText' : 'muted'} />
      </Tap>
      {!(done && !program.inOrder) && (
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
  if (isForgotten(workout, now)) {
    const { hasData, endKnown } = openItems(workout);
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
  dots: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: 90, gap: space.xs },
  dot: { width: 9, height: 9, borderRadius: 5 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  template: { flexDirection: 'row', alignItems: 'stretch' },
  templateName: { flex: 1, minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: space.l, paddingVertical: space.m },
  templateStart: { minWidth: TOUCH, justifyContent: 'center', paddingHorizontal: space.l },
});
