import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { dayKey } from '../../core/ease';
import { clock, parseNum } from '../../core/format';
import { runSpan } from '../../core/run-stats';
import { EFFORT, fieldsOf, isLong, MAX_GRADE, MAX_HOURS, mostOf, sportOf, unitMs, unitOf, unitsOf, valueFrom, type Field, type LiveUnit, type UnitData } from '../../core/sports';
import type { Sport, Workout } from '../../core/types';
import { easeInHint, isCalm } from '../../core/workout';
import { openMusic } from '../../features/music';
import { entryDetails, fieldName } from '../../features/sports';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { correctUnit, logUnit, unitActions } from '../../state/sports';
import { fullLibrary, getState, langOf, useApp } from '../../state/store';
import { Chip, Chips } from '../../ui/Chip';
import { DateField } from '../../ui/DateField';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Button, Card, Group, IconButton, Row, Text } from '../../ui/kit';
import { NumberRow } from '../../ui/NumberRow';
import { TextField } from '../../ui/TextField';
import { space } from '../../ui/theme';
import { useNow } from '../../ui/useNow';

/** Drei Wege, ein Formular: die laufende Einheit, eine nachgetragene (`id`: Sportart) oder eine gespeicherte (`workout`). */
export default function UnitPage() {
  const { id, workout: workoutId } = useLocalSearchParams<{ id?: string; workout?: string }>();
  const library = useApp(fullLibrary);
  const unit = useApp((s) => s.unit);
  // Bis das Blatt nach dem Speichern zu ist, bleibt stehen, was da war.
  const [live] = useState(unit);
  const [saved] = useState(() => library.workouts.find((w) => w.id === workoutId));
  // Eine laufende Einheit behält ihre Angaben vom Start, sonst würden aus 5 km plötzlich 5 m.
  const [sport] = useState(() => (id ? undefined : live?.sport) ?? sportOf(library, id ?? live?.sportId));
  if (saved) return <Form workout={saved} />;
  if (sport) return <Form sport={sport} live={id ? undefined : live ?? undefined} />;
  // Die Sportart gibt es nicht mehr. Die Zeit lässt sich trotzdem sichern.
  if (live) return <Form sport={{ id: live.sportId, name: t('session'), icon: 'other', domain: 'gym', fields: [], draft: false, archived: false }} live={live} />;
  return null;
}

interface Inputs {
  inputs: Record<string, string>;
  effort: number | null;
  /** Leer: Bei der laufenden Einheit zählt die Uhr. */
  minutes: string;
}

function startOf(workout: Workout | undefined, live: LiveUnit | undefined, lang: 'de' | 'en'): Inputs {
  if (!workout) return { inputs: live?.inputs ?? {}, effort: live?.effort ?? null, minutes: live?.minutes ?? '' };
  const { values, effort, secs } = unitOf(workout.exercises[0]);
  const shown = (v: number | string) => (typeof v === 'number' && lang === 'de' ? String(v).replace('.', ',') : String(v));
  return { inputs: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, shown(v)])), effort, minutes: String(Math.max(1, Math.round(secs / 60))) };
}

function Form({ sport, live, workout }: { sport?: Sport; live?: LiveUnit; workout?: Workout }) {
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const running = useApp((s) => s.unit);
  const paused = !running || !!running.pausedAt;
  const now = useNow(!!live && !paused);
  const [before] = useState(() => startOf(workout, live, lang));
  const [form, setForm] = useState(before);
  const [today] = useState(() => dayKey(Date.now()));
  const [day, setDay] = useState(today);
  const [byHand, setByHand] = useState(live?.minutes != null);
  const [tried, setTried] = useState(false);
  const left = useRef(false);

  const fields = workout ? unitOf(workout.exercises[0]).fields : fieldsOf(sport!.fields);
  const seconds = live && running ? unitMs(running, now) / 1000 : 0;
  const long = !!live && !!running && isLong(running, now);
  const typesTime = !live || byHand || long;
  const last = sport && unitsOf(library, sport.id)[0]?.exercises.find((e) => e.sportId === sport.id);

  const minutes = parseNum(form.minutes);
  const minutesOk = minutes != null && minutes >= 1 && minutes <= MAX_HOURS * 60;
  const wrong = fields.find((f) => valueFrom(f, form.inputs[f.id] ?? '') === undefined);
  const error = typesTime && !minutesOk ? t('unitMinutes', { n: MAX_HOURS }) : wrong ? t('unitValue', { name: fieldName(wrong), n: mostOf(wrong)! }) : null;

  const edit = (patch: Partial<Inputs>, hand = byHand) => {
    const next = { ...form, ...patch };
    setForm(next);
    // Stürzt die App ab oder geht das Blatt zu, ist noch alles da.
    if (live) unitActions.edit({ inputs: next.inputs, effort: next.effort, minutes: hand || next.minutes ? next.minutes : undefined });
  };
  const setInput = (field: Field, value: string) => edit({ inputs: { ...form.inputs, [field.id]: value } });

  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  const cancel = () => {
    if (!live && (form !== before || day !== today)) confirm(t('discardChanges'), '', t('intervalDiscard'), back, true, t('keepEditing'));
    else back();
  };
  const write = () => {
    if (left.current) return;
    // Unverändert bleibt es bei den genauen Sekunden.
    const kept = workout && form.minutes === before.minutes ? unitOf(workout.exercises[0]).secs : 0;
    const data: UnitData = {
      secs: kept || (typesTime ? Math.round(minutes! * 60) : Math.max(1, Math.round(unitMs(getState().unit ?? live!, Date.now()) / 1000))),
      effort: form.effort,
      values: Object.fromEntries(fields.flatMap((f) => {
        const value = valueFrom(f, form.inputs[f.id] ?? '');
        return value == null ? [] : [[f.id, value]];
      })),
    };
    if (live) {
      const done = unitActions.finish(sport!, data, typesTime);
      if (!done) return;
      left.current = true;
      haptic.success();
      void syncNow();
      const full = fullLibrary(getState());
      const ease = easeInHint(full, done) ?? (isCalm(full, done) ? 'calm' : null);
      return router.replace({ pathname: '/summary', params: { id: done.id, ...(ease && { ease }) } });
    }
    if (workout) correctUnit(workout.id, data, unitOf(workout.exercises[0]));
    else logUnit(sport!, data, runSpan(day, data.secs, Date.now()));
    haptic.success();
    // Erst wenn die Seite zu ist, sonst geht die Ansage im Wechsel unter.
    setTimeout(() => AccessibilityInfo.announceForAccessibility(t('unitSaved')), 800);
    void syncNow();
    back();
  };
  const save = () => {
    if (error) {
      haptic.warning();
      setTried(true);
      return AccessibilityInfo.announceForAccessibility(error);
    }
    if (live && !typesTime && seconds < 60) confirm(t('unitShort'), t('unitShortBody'), t('finishAndSave'), write);
    else write();
  };

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !!live, headerRight: live && (() => <IconButton icon="music.note" label={t('musicOpen')} color="text" onPress={openMusic} />) }} />
      <FormPage
        title={workout ? workout.templateName ?? t('session') : sport!.name} action={t(live ? 'unitFinish' : 'save')} cancelLabel={live ? t('close') : undefined}
        error={tried ? error : null} onCancel={cancel} onSave={save}>
        {live && (
          <Card style={{ alignItems: 'center', gap: space.m }}>
            <Text variant="label" color={paused ? 'warn' : 'accentText'}>{t(paused ? 'unitPaused' : 'unitRunning')}</Text>
            <Text maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 56, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{clock(seconds)}</Text>
            {long && <Text style={{ textAlign: 'center' }}>{t('unitLong')}</Text>}
            <View style={{ alignSelf: 'stretch', gap: space.s }}>
              <Button
                label={t(paused ? 'resume' : 'runPause')} icon={paused ? 'play.fill' : 'pause.fill'} kind="secondary"
                onPress={() => { haptic.press(); if (paused) unitActions.resume(); else unitActions.pause(); }}
              />
              {!long && <Button label={t(byHand ? 'unitUseClock' : 'unitByHand')} kind="quiet" onPress={() => { haptic.tap(); setByHand(!byHand); edit({ minutes: '' }, !byHand); }} />}
            </View>
          </Card>
        )}
        {(typesTime || fields.some((f) => mostOf(f) != null)) && <Group>
          {typesTime && <NumberRow first whole title={t('duration')} unit={t('minutesShort')} spokenUnit={t('minutes')} value={form.minutes} maxLength={4} autoFocus={!workout && (!live || (byHand && live.minutes == null))} onChange={(value) => edit({ minutes: value })} />}
          {!live && !workout && <Row title={t('measureDate')} right={<DateField label={t('measureDate')} value={day} max={today} onChange={setDay} />} />}
          {fields.filter((f) => mostOf(f) != null).map((f, i) => (
            <NumberRow
              key={f.id} first={!typesTime && i === 0} fieldWidth={f.kind === 'distance' ? undefined : 72} whole={f.kind !== 'distance'} title={fieldName(f)} unit={f.kind === 'distance' ? f.unit! : ''}
              spokenUnit={f.kind === 'distance' ? t(f.unit === 'm' ? 'metres' : 'kilometres') : t('blockNumber')} value={form.inputs[f.id] ?? ''} onChange={(value) => setInput(f, value)}
            />
          ))}
        </Group>}
        {fields.map((f) => (f.kind === 'grade' ? (
          <TextField key={f.id} label={`${fieldName(f)} (${t('gradeExample')})`} value={form.inputs[f.id] ?? ''} maxLength={MAX_GRADE} autoCorrect={false} autoCapitalize="none" onChangeText={(value) => setInput(f, value)} />
        ) : f.kind === 'focus' ? (
          <Choice key={f.id} title={fieldName(f)} options={f.options!} value={form.inputs[f.id] ?? ''} onChange={(value) => setInput(f, value)} />
        ) : null))}
        <View style={{ gap: space.s }}>
          <Text variant="label" color="muted" accessibilityRole="header">{t('unitEffort')}</Text>
          <Chips>
            {EFFORT.map((n) => (
              <Chip key={n} label={String(n)} spoken={`${t('unitEffort')}: ${t('effortOf', { n })}`} on={form.effort === n} onPress={() => edit({ effort: form.effort === n ? null : n })} />
            ))}
          </Chips>
          <Text variant="small" color="muted">{t('unitEffortHint')}</Text>
        </View>
        {!workout && last && <Text color="muted">{t('unitLast', { values: entryDetails(last, lang).join(' · ') })}</Text>}
        {live && (
          <Button label={t('intervalDiscard')} kind="danger" onPress={() => confirm(t('unitDiscardTitle'), t('unitDiscardBody'), t('intervalDiscard'), () => {
            haptic.warning();
            back();
            unitActions.discard();
          }, true)} />
        )}
      </FormPage>
    </>
  );
}

/** Mehrere möglich. Gespeichert wird „Technik, Sparring“, in der Reihenfolge der Sportart. */
function Choice({ title, options, value, onChange }: { title: string; options: string[]; value: string; onChange: (value: string) => void }) {
  const chosen = value ? value.split(', ') : [];
  // Eine Auswahl von früher, die es in der Sportart nicht mehr gibt, bleibt sichtbar.
  const all = [...options, ...chosen.filter((x) => !options.includes(x))];
  return (
    <View style={{ gap: space.s }}>
      <Text variant="label" color="muted" accessibilityRole="header">{title}</Text>
      <Chips>
        {all.map((x) => (
          <Chip key={x} label={x} mark="✓" on={chosen.includes(x)} onPress={() => onChange(all.filter((y) => (y === x ? !chosen.includes(x) : chosen.includes(y))).join(', '))} />
        ))}
      </Chips>
    </View>
  );
}
