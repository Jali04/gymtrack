import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type PropsWithChildren, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View, type HostInstance } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { templateFromWorkout } from '../core/arrange';
import { workoutDomain } from '../core/exercises';
import { bestMoment, workoutGlow } from '../core/glow';
import { isRun, type Route } from '../core/run';
import { isUnit } from '../core/sports';
import type { Library, Workout } from '../core/types';
import { isReturn } from '../core/weeks';
import { summarize } from '../core/workout';
import { MomentCard, MusclesCard, RouteMoment } from '../features/finish-cards';
import { valueText } from '../features/progress';
import { RunStats } from '../features/RouteCard';
import { shareRoute } from '../features/ShareImage';
import { UnitLines } from '../features/UnitLines';
import { WeekGlow } from '../features/WeekGlow';
import { haptic } from '../lib/haptics';
import { Stat } from '../ui/Stat';
import { exerciseName, locale, t, type TextKey } from '../lib/i18n';
import { GUEST, storage } from '../state/storage';
import { draftActions, fullLibrary, langOf, unitOf, useApp, type SyncStatus } from '../state/store';
import { Button, Card, Icon, Text } from '../ui/kit';
import { Pop } from '../ui/motion';
import { RECORD, space, Stage, useColors, useIsLight } from '../ui/theme';

/** Dann lädt nichts von selbst hoch, die Person muss etwas tun. */
const WAITING: Partial<Record<SyncStatus, TextKey>> = { expired: 'savedExpired', consent: 'savedConsent' };

/** Höchstens drei Karten zum Weitertippen. Auf der letzten steht alles, was man noch wissen oder tun kann. */
export default function SummaryScreen() {
  const { id, ease } = useLocalSearchParams<{ id: string; ease?: string }>();
  const library = useApp(fullLibrary);
  const scope = useApp((s) => s.scope);
  const [at, setAt] = useState(0);
  const workout = library.workouts.find((w) => w.id === id);
  // Einmal berechnen: Ein Abgleich im Hintergrund soll keine Karte unter dem Daumen austauschen.
  const [intro] = useState(() => (workout && !ease ? introOf(library, workout, storage.routesOf(scope, workout.id)) : []));
  if (!workout) return null;
  const card = intro[at];
  const go = (to: number) => {
    setAt(to);
    haptic.tap();
  };
  return (
    <Stage value={intro.length > 0}>
      <Frame at={at} count={intro.length + 1} look={card?.look ?? (intro.length ? 'dark' : 'plain')} onNext={card ? () => go(at + 1) : () => router.back()} onSkip={card && (() => go(intro.length))}>
        {card ? (
          <ScrollView key={at} contentContainerStyle={{ flexGrow: 1 }}>
            {/* Weiter geht es auch mit einem Tipp irgendwohin, links zurück. Für VoiceOver gibt es den Knopf. */}
            <Pressable accessible={false} onPress={(e) => go(at > 0 && e.nativeEvent.pageX < BACK_ZONE ? at - 1 : at + 1)} style={{ flexGrow: 1 }}>
              <Animated.View entering={FadeIn.duration(220)} style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingVertical: space.l }}>{card.body}</Animated.View>
            </Pressable>
          </ScrollView>
        ) : <Overview workout={workout} ease={ease} compact={intro.length > 0} />}
      </Frame>
    </Stage>
  );
}

type Look = 'plain' | 'dark' | 'glow' | 'gold';
interface Intro {
  look: Look;
  body: ReactNode;
}

/** So breit ist der Streifen links, der zurückblättert. */
const BACK_ZONE = 90;

/** Karten vor der Übersicht. Was es nicht gibt, fehlt: kein Rekord, keine Karte. */
function introOf(library: Library, workout: Workout, routes: Route[]): Intro[] {
  const cards: Intro[] = [];
  const glows = workoutGlow(library, workout);
  const route = shareRoute(library, workout, routes);
  if (route) cards.push({ look: 'dark', body: <RouteMoment route={route} workout={workout} /> });
  if (Object.keys(glows).length) {
    const sum = summarize(library, workout);
    cards.push({ look: 'glow', body: <MusclesCard glows={glows} sum={sum} /> });
  }
  const moment = bestMoment(library, workout);
  if (moment) cards.push({ look: moment.kind === 'record' ? 'gold' : 'dark', body: <MomentCard moment={moment} /> });
  return cards;
}

/** Fortschritt oben, Knöpfe unten: auf jeder Karte an derselben Stelle. */
function Frame({ at, count, look, onNext, onSkip, children }: PropsWithChildren<{ at: number; count: number; look: Look; onNext: () => void; onSkip?: () => void }>) {
  const c = useColors();
  const light = useIsLight();
  const insets = useSafeAreaInsets();
  const gold = look === 'gold';
  const ink = gold ? c.onAccent : c.text;
  // VoiceOver bliebe sonst unten auf dem Knopf, und ein Doppeltipp zu viel schließt die letzte Karte ungehört.
  const top = useRef<HostInstance>(null);
  const before = useRef(at);
  useEffect(() => {
    if (before.current !== at && top.current) AccessibilityInfo.sendAccessibilityEvent?.(top.current, 'focus');
    before.current = at;
  }, [at]);
  return (
    <View style={{ flex: 1, backgroundColor: gold ? RECORD : c.bg, paddingHorizontal: space.l, paddingBottom: insets.bottom + space.s, paddingTop: insets.top + space.m }}>
      {/* Im Vollbild fragt iOS die Seite selbst, <StatusBar> wirkt hier nicht. „auto“ ginge nach dem Handy statt nach der Wahl in der App. */}
      <Stack.Screen options={{ statusBarStyle: gold || (look === 'plain' && light) ? 'dark' : 'light' }} />
      {look === 'glow' && <Ember color={c.glowSolid} />}
      {count > 1 && (
        <View ref={top} accessible accessibilityLabel={t('cardOf', { i: at + 1, n: count })} style={{ flexDirection: 'row', gap: space.xs }}>
          {Array.from({ length: count }, (_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: ink, opacity: i <= at ? 1 : 0.3 }} />)}
        </View>
      )}
      <View style={{ flex: 1, marginBottom: space.s }}>{children}</View>
      <Button label={t(onSkip ? 'next' : 'close')} onPress={onNext} style={gold && { backgroundColor: c.onAccent }} color={gold ? 'text' : undefined} />
      {count > 1 && (onSkip
        ? <Button label={t('skip')} kind="quiet" color={gold ? 'onAccent' : undefined} onPress={onSkip} />
        : <View style={{ height: 50 }} />)}
    </View>
  );
}

/** Rotes Glimmen hinter der Figur */
const Ember = ({ color }: { color: string }) => (
  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%">
      <Defs>
        <RadialGradient id="ember" cx="50%" cy="38%" rx="75%" ry="42%">
          <Stop offset="0" stopColor={color} stopOpacity={0.38} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#ember)" />
    </Svg>
  </View>
);

/** Die letzte Karte, und die einzige für alle, die krank sind oder bewusst leichter trainiert haben. */
function Overview({ workout, ease, compact }: { workout: Workout; ease?: string; compact: boolean }) {
  const c = useColors();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const guest = useApp((s) => s.scope === GUEST);
  const pending = useApp((s) => s.localWorkouts.some((w) => w.id === workout.id));
  const sync = useApp((s) => s.sync);
  const template = library.templates.find((x) => x.id === workout.templateId);
  const changed = template && templateFromWorkout(library, template, workout);
  const editTemplate = () => {
    if (!changed) return;
    draftActions.openWith(template.id, changed);
    router.push('/template/edit');
  };
  const sum = summarize(library, workout);
  const volume = sum.volumeKg == null ? null : Math.round(unit === 'lbs' ? sum.volumeKg * 2.2046226218 : sum.volumeKg);

  // Wer krank ist oder bewusst leichter trainiert hat, wird nicht angefeuert.
  const sick = ease === 'sick';
  const light = ease === 'deload';

  const circle = compact ? 52 : 76;
  const setsWord = t(sum.sets === 1 ? 'setsOne' : 'sets');
  const setsLabel = sum.warmups ? `${setsWord} + ${sum.warmups} ${t('warmups')}` : setsWord;

  return (
    <ScrollView contentContainerStyle={{ gap: space.l, flexGrow: 1, justifyContent: 'center', paddingVertical: space.l }}>
      <View style={{ alignItems: 'center', gap: space.s, marginBottom: compact ? 0 : space.l }}>
        <Pop on atStart={!sick} style={{ width: circle, height: circle, borderRadius: circle / 2, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="checkmark" size={circle * 0.45} color="onAccent" />
        </Pop>
        <Text variant="hero" accessibilityRole="header">{t(sick ? 'savedSick' : 'wellDone')}</Text>
        {(sick || light) && <Text style={{ textAlign: 'center' }}>{t(sick ? 'savedSickBody' : 'savedDeload')}</Text>}
        {!sick && isReturn(library, workout) && <Text style={{ textAlign: 'center' }}>{t('welcomeBack')}</Text>}
        <Text color="muted">{workout.templateName ?? t('freeWorkout')}</Text>
      </View>
      {!ease && <WeekGlow library={library} now={workout.startTime} />}
      {isRun(library, workout) ? <RunStats workout={workout} /> : isUnit(workout) ? <Card><UnitLines entry={workout.exercises[0]} /></Card> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
        <Stat value={`${sum.minutes}`} label={t('minutesShort')} />
        {(sum.sets > 0 || workoutDomain(library, workout) !== 'mobility') && <Stat value={`${sum.sets}`} label={setsLabel} />}
        {sum.mobility.minutes > 0 && <Stat value={`${sum.mobility.minutes}`} label={t('mobilityLabel')} />}
        {sum.mobility.sets > 0 && <Stat value={`${sum.mobility.sets}`} label={t(sum.mobility.sets === 1 ? 'mobilitySetLabel' : 'mobilitySetsLabel')} />}
        {volume != null && <Stat value={volume.toLocaleString(locale())} label={`${unit} ${t('volume')}`} />}
      </View>}
      {sum.records.length > 0 && (
        <Card>
          <Text variant="label" color={ease ? 'muted' : 'gold'}>{t('records')}</Text>
          {sum.records.map((r, i) => (
            <Animated.View key={i} entering={ease ? undefined : FadeInDown.delay(250 + i * 80).duration(250)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
              <Icon name="trophy.fill" color={ease || r.kind === 'e1rm' ? 'muted' : 'gold'} />
              <Text style={{ flex: 1 }}>{exerciseName(r.name)}</Text>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="headline">{r.kind === 'reps' ? `${r.value} ${t('repsLong')}` : valueText(r.kind, r.value, unit, lang)}</Text>
                {r.kind === 'e1rm' && <Text variant="small" color="muted">{t('estimated1rm')}</Text>}
              </View>
            </Animated.View>
          ))}
        </Card>
      )}
      {!sick && <Button label={t('shareWorkout')} icon="square.and.arrow.up.fill" kind="secondary" onPress={() => router.push({ pathname: '/share/[id]', params: { id: workout.id } })} />}
      {changed && (
        <Card style={{ gap: space.m }}>
          <View style={{ flexDirection: 'row', gap: space.m }}>
            <Icon name="list.bullet" color="accentText" />
            <Text style={{ flex: 1 }}>
              {[
                ...changed.replaced.map(({ from, to }) => t('templateSwapped', { from: exerciseName(from.name), to: exerciseName(to.name) })),
                changed.added.length ? t('templateNew', { exercises: changed.added.map((x) => exerciseName(x.name)).join(', ') }) : '',
                t(changed.added.length || changed.replaced.length ? 'templateKeep' : 'templateOrder', { name: template.name }),
              ].filter(Boolean).join(' ')}
            </Text>
          </View>
          <Button label={t('templateAdjust')} kind="secondary" onPress={editTemplate} />
        </Card>
      )}
      <Text variant="small" color="muted" style={{ textAlign: 'center' }}>
        {t(guest ? 'savedLocal' : !pending ? 'savedCloud' : WAITING[sync] ?? 'savedPending')}
      </Text>
    </ScrollView>
  );
}
