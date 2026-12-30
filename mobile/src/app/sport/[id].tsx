import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { absenceOn, dayKey } from '../../core/ease';
import { clock } from '../../core/format';
import { sportOf, unitOf, unitsOf } from '../../core/sports';
import { dayText } from '../../features/history';
import { startUnit } from '../../features/LabView';
import { sportIcon, unitDetails } from '../../features/sports';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { useRun } from '../../state/run';
import { patchSport } from '../../state/sports';
import { fullLibrary, langOf, useApp } from '../../state/store';
import { Badge, Button, Card, Group, Icon, Row, Tap, Text } from '../../ui/kit';
import { Stat } from '../../ui/Stat';
import { space, TOUCH } from '../../ui/theme';

const SHOWN = 20;

/** Eine Sportart: starten, eintragen und alle Einheiten */
export default function SportPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const library = useApp(fullLibrary);
  const lang = useApp(langOf);
  const unit = useApp((s) => s.unit);
  const busy = useApp((s) => !!s.current);
  const { run } = useRun();
  const [all, setAll] = useState(false);
  const sport = sportOf(library, id);
  // Auf einem anderen Gerät gelöscht
  if (!sport) return <View style={{ padding: space.l }}><Text color="muted">{t('sportGone')}</Text></View>;
  const sick = absenceOn(library, dayKey(Date.now()))?.mode === 'sick';
  const units = unitsOf(library, sport.id);
  const seconds = units.reduce((sum, w) => sum + w.exercises.filter((e) => e.sportId === sport.id).reduce((s, e) => s + unitOf(e).secs, 0), 0);
  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{
        title: '',
        headerRight: () => (
          <Tap onPress={() => router.push({ pathname: '/sport/edit', params: { id: sport.id } })} style={{ minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.s }}>
            <Text color="accentText">{t('edit')}</Text>
          </Tap>
        ),
      }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <Badge icon={sportIcon(sport.icon)} />
          <Text variant="hero" accessibilityRole="header" style={{ flex: 1 }}>{sport.name}</Text>
        </View>
        {sport.archived ? (
          <Card style={{ gap: space.m }}>
            <Text color="muted">{t('sportArchived')}</Text>
            <Button label={t('sportRestore')} kind="secondary" icon="arrow.counterclockwise" onPress={() => {
              haptic.success();
              patchSport(sport.id, { archived: false });
              void syncNow();
            }} />
          </Card>
        ) : (
          <View style={{ gap: space.m }}>
            {sick && (
              <Card style={{ flexDirection: 'row' }}>
                <Icon name="bed.double.fill" color="red" />
                <Text variant="small" style={{ flex: 1 }}>{t('easeInSick')}</Text>
              </Card>
            )}
            {unit ? <Button label={t('unitOpen')} icon="play.fill" onPress={() => router.push('/sport/unit')} />
              : busy || run ? <Text color="muted">{t('unitBusy')}</Text>
              : <Button label={t('start')} accessibilityLabel={t('startNamed', { name: sport.name })} icon="play.fill" kind={sick ? 'secondary' : 'primary'} style={{ minHeight: 64 }} onPress={() => startUnit(sport)} />}
            <Button label={t('unitLog')} icon="pencil" kind="secondary" onPress={() => router.push({ pathname: '/sport/unit', params: { id: sport.id } })} />
          </View>
        )}
        {units.length > 0 ? (
          <>
            <View style={{ flexDirection: 'row', gap: space.m }}>
              <Stat value={String(units.length)} label={t(units.length === 1 ? 'session' : 'sessions')} />
              <Stat value={clock(seconds)} label={t('unitTotal')} />
            </View>
            <Group title={t('unitsAll')}>
              {(all ? units : units.slice(0, SHOWN)).map((w, i) => (
                <Row
                  key={w.id} first={i === 0} title={unitDetails(w, lang)?.join(' · ') ?? w.templateName ?? t('freeWorkout')} detail={dayText(w)}
                  onPress={() => router.push({ pathname: '/history/[id]', params: { id: w.id } })}
                />
              ))}
            </Group>
            {!all && units.length > SHOWN && <Button label={t('showAll')} kind="secondary" onPress={() => setAll(true)} />}
          </>
        ) : <Text color="muted">{t('noUnitYet')}</Text>}
      </ScrollView>
    </View>
  );
}
