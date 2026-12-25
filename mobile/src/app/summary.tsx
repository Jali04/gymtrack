import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { templateFromWorkout } from '../core/arrange';
import { absenceOn, dayKey } from '../core/ease';
import { workoutDomain } from '../core/exercises';
import { summarize } from '../core/workout';
import { valueText } from '../features/progress';
import { exerciseName, locale, t, type TextKey } from '../lib/i18n';
import { GUEST } from '../state/storage';
import { draftActions, fullLibrary, langOf, unitOf, useApp, type SyncStatus } from '../state/store';
import { Button, Card, Icon, Text } from '../ui/kit';
import { Pop } from '../ui/motion';
import { space, useColors } from '../ui/theme';

/** Dann lädt nichts von selbst hoch, die Person muss etwas tun. */
const WAITING: Partial<Record<SyncStatus, TextKey>> = { expired: 'savedExpired', consent: 'savedConsent' };

export default function SummaryScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const guest = useApp((s) => s.scope === GUEST);
  const pending = useApp((s) => s.localWorkouts.some((w) => w.id === id));
  const sync = useApp((s) => s.sync);
  const workout = library.workouts.find((w) => w.id === id);
  if (!workout) return null;
  const template = library.templates.find((x) => x.id === workout.templateId);
  const changed = template && templateFromWorkout(library, template, workout);
  const editTemplate = () => {
    if (!changed) return;
    draftActions.openWith(template.id, changed);
    router.push('/template/edit');
  };
  const sum = summarize(library, workout);
  const volume = sum.volumeKg == null ? null : Math.round(unit === 'lbs' ? sum.volumeKg * 2.2046226218 : sum.volumeKg);

  // Krank oder im Deload gibt es nichts anzufeuern.
  const mode = absenceOn(library, dayKey(workout.startTime))?.mode;
  const sick = mode === 'sick';
  const light = mode === 'deload' && !workout.normal;
  const calm = sick || light;

  const setsWord = t(sum.sets === 1 ? 'setsOne' : 'sets');
  const setsLabel = sum.warmups ? `${setsWord} + ${sum.warmups} ${t('warmups')}` : setsWord;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg, padding: space.l, paddingBottom: insets.bottom + space.l, paddingTop: insets.top + space.xl }}>
      <ScrollView contentContainerStyle={{ gap: space.l, flexGrow: 1, justifyContent: 'center' }}>
        <View style={{ alignItems: 'center', gap: space.s, marginBottom: space.l }}>
          <Pop on atStart={!sick} style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="checkmark" size={34} color="onAccent" />
          </Pop>
          <Text variant="hero">{t(sick ? 'savedSick' : 'wellDone')}</Text>
          {(sick || light) && <Text style={{ textAlign: 'center' }}>{t(sick ? 'savedSickBody' : 'savedDeload')}</Text>}
          <Text color="muted">{workout.templateName ?? t('freeWorkout')}</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
          <Stat value={`${sum.minutes}`} label={t('minutesShort')} />
          {(sum.sets > 0 || workoutDomain(library, workout) !== 'mobility') && <Stat value={`${sum.sets}`} label={setsLabel} />}
          {sum.mobility.minutes > 0 && <Stat value={`${sum.mobility.minutes}`} label={t('mobilityLabel')} />}
          {sum.mobility.sets > 0 && <Stat value={`${sum.mobility.sets}`} label={t(sum.mobility.sets === 1 ? 'mobilitySetLabel' : 'mobilitySetsLabel')} />}
          {volume != null && <Stat value={volume.toLocaleString(locale())} label={`${unit} ${t('volume')}`} />}
        </View>
        {sum.records.length > 0 && (
          <Card>
            <Text variant="label" color={calm ? 'muted' : 'gold'}>{t('records')}</Text>
            {sum.records.map((r, i) => (
              <Animated.View key={r.name} entering={calm ? undefined : FadeInDown.delay(250 + i * 80).duration(250)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
                <Icon name="trophy.fill" color={calm ? 'muted' : 'gold'} />
                <Text style={{ flex: 1 }}>{exerciseName(r.name)}</Text>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="headline">{r.kind === 'reps' ? `${r.value} ${t('repsLong')}` : valueText(r.kind, r.value, unit, lang)}</Text>
                  {r.kind === 'e1rm' && <Text variant="small" color="muted">{t('estimated1rm')}</Text>}
                </View>
              </Animated.View>
            ))}
          </Card>
        )}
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
      <Button label={t('close')} onPress={() => router.back()} />
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Card style={{ flexGrow: 1, flexBasis: '26%', alignItems: 'center', gap: space.xs, paddingHorizontal: space.s }}>
      <Text variant="title" numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text variant="small" color="muted" style={{ textAlign: 'center' }}>{label}</Text>
    </Card>
  );
}
