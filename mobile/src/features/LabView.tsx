import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { clock } from '../core/format';
import { fieldsOf, isLong, sortedSports, sportOf, unitMs } from '../core/sports';
import type { Library, Sport, Workout } from '../core/types';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { useRun } from '../state/run';
import { deleteSport, patchSport, unitActions } from '../state/sports';
import { langOf, sportsReady, useApp } from '../state/store';
import { confirm } from '../ui/dialogs';
import { Chip, Chips } from '../ui/Chip';
import { Badge, Button, Card, Group, Icon, IconButton, Row, Tap, Text } from '../ui/kit';
import { space, TOUCH, useColors } from '../ui/theme';
import { useNow } from '../ui/useNow';
import { dayText } from './history';
import { fieldLong, SAMPLES, SPORT_ICON_NAME, SPORT_ICONS, sportIcon, unitDetails } from './sports';

export function startUnit(sport: Sport) {
  haptic.press();
  if (unitActions.start(sport)) openUnit();
}
/** Nie zweimal übereinander, auch nicht nach einem Doppeltipp */
export const openUnit = () => router.navigate('/sport/unit');

/** Laufende Einheit, auf jeder Seite des Tabs „Training“ */
export function UnitCard({ library }: { library: Library }) {
  const unit = useApp((s) => s.unit);
  const now = useNow(!!unit && !unit.pausedAt);
  if (!unit) return null;
  const long = isLong(unit, now);
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="label" color={unit.pausedAt || long ? 'warn' : 'accentText'}>{t(unit.pausedAt ? 'unitPaused' : 'unitRunning')}</Text>
        <Text variant="hero" style={styles.number}>{clock(unitMs(unit, now) / 1000)}</Text>
        <Text color="muted">{(sportOf(library, unit.sportId) ?? unit.sport)?.name ?? t('session')}</Text>
        {long && <Text>{t('unitLong')}</Text>}
      </View>
      <Button label={t('unitOpen')} icon="play.fill" onPress={openUnit} />
    </Card>
  );
}

/** Die Seite „Lab“ im Tab „Training“: eigene Sportarten. `quiet`: krank */
export function LabView({ library, quiet }: { library: Library; quiet: boolean }) {
  const ready = useApp(sportsReady);
  const busy = useApp((s) => !!s.unit || !!s.current);
  const { run } = useRun();
  const [open, setOpen] = useState(false);
  if (!ready) return <Card><Text color="muted">{t('labMissing')}</Text></Card>;
  const all = sortedSports(library);
  const own = all.filter(({ sport }) => !sport.draft && !sport.archived);
  const archived = all.filter(({ sport }) => !sport.draft && sport.archived);
  const drafts = all.filter(({ sport }) => sport.draft);
  const startable = !busy && !run;
  return (
    <>
      {quiet && (
        <Card style={{ flexDirection: 'row' }}>
          <Icon name="bed.double.fill" color="red" />
          <Text variant="small" style={{ flex: 1 }}>{t('easeInSick')}</Text>
        </Card>
      )}
      {drafts.map(({ sport }) => <DraftCard key={sport.id} sport={sport} />)}
      {own.length ? (
        <Group>{own.map(({ sport, last }, i) => <SportLine key={sport.id} sport={sport} last={last} first={i === 0} startable={startable} quiet={quiet} />)}</Group>
      ) : (
        <Card style={{ gap: space.m }}>
          <Text variant="headline">{t('labNone')}</Text>
          <Text color="muted">{t('labNoneBody')}</Text>
          <Chips>
            {SAMPLES.map((sample) => (
              <Chip key={sample} label={t(SPORT_ICON_NAME[sample])} hint={t('sampleHint')} icon={SPORT_ICONS[sample]} on={false} onPress={() => router.push({ pathname: '/sport/edit', params: { sample } })} />
            ))}
          </Chips>
        </Card>
      )}
      <Button label={t('newSport')} icon="plus" kind={own.length ? 'secondary' : 'primary'} onPress={() => router.push('/sport/edit')} />
      <Button label={t('sportByClaude')} kind="plain" onPress={() => router.navigate('/claude')} />
      {archived.length > 0 && (
        <Group>
          <Row
            first icon="archivebox.fill" quiet title={t('archivedSports')} detail={String(archived.length)} expanded={open}
            right={<Icon name={open ? 'chevron.up' : 'chevron.down'} size={14} color="muted" />}
            onPress={() => { haptic.tap(); setOpen(!open); }}
          />
          {open && archived.map(({ sport }) => <Row key={sport.id} icon={sportIcon(sport.icon)} quiet title={sport.name} onPress={() => openSport(sport)} />)}
        </Group>
      )}
    </>
  );
}

const openSport = (sport: Sport) => router.push({ pathname: '/sport/[id]', params: { id: sport.id } });

function SportLine({ sport, last, first, startable, quiet }: { sport: Sport; last: Workout | null; first: boolean; startable: boolean; quiet: boolean }) {
  const c = useColors();
  const lang = useApp(langOf);
  const details = last && unitDetails(last, lang);
  return (
    <View style={[styles.line, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }]}>
      <Tap onPress={() => openSport(sport)} style={styles.name}>
        <Badge icon={sportIcon(sport.icon)} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text>{sport.name}</Text>
          <Text variant="small" color="muted">{last ? [dayText(last), ...(details ?? [])].join(' · ') : t('noUnitYet')}</Text>
        </View>
      </Tap>
      {startable && <IconButton icon="play.fill" label={t('startNamed', { name: sport.name })} color={quiet ? 'muted' : 'accentText'} size={22} onPress={() => startUnit(sport)} />}
    </View>
  );
}

/** Vorschlag einer verbundenen KI. Erst mit „Übernehmen“ wird daraus eine Sportart. */
function DraftCard({ sport }: { sport: Sport }) {
  const c = useColors();
  return (
    <Card style={{ gap: space.m, backgroundColor: c.accentSoft }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s }}>
        <Icon name="sparkles" size={16} color="accentText" />
        <Text variant="label" color="accentText" style={{ flex: 1 }}>{t('sportDraft')}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
        <Badge icon={sportIcon(sport.icon)} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="headline">{sport.name}</Text>
          <Text variant="small" color="muted">{[t('duration'), ...fieldsOf(sport.fields).map(fieldLong), t('unitEffort')].join(' · ')}</Text>
          <Text variant="small" color="muted">{t(sport.domain === 'mobility' ? 'sportCountsMobility' : 'sportCountsGym')}</Text>
        </View>
      </View>
      <Button label={t('draftAccept')} accessibilityLabel={`${t('draftAccept')}: ${sport.name}`} icon="checkmark" onPress={() => {
        haptic.success();
        patchSport(sport.id, { draft: false });
        void syncNow();
      }} />
      <View style={{ flexDirection: 'row', gap: space.m }}>
        <Button label={t('draftChange')} accessibilityLabel={`${t('draftChange')}: ${sport.name}`} kind="secondary" style={{ flex: 1 }} onPress={() => router.push({ pathname: '/sport/edit', params: { id: sport.id } })} />
        <Button label={t('draftReject')} accessibilityLabel={`${t('draftReject')}: ${sport.name}`} kind="danger" style={{ flex: 1 }} onPress={() => confirm(t('draftRejectTitle', { name: sport.name }), '', t('draftReject'), () => {
          haptic.warning();
          deleteSport(sport.id);
          void syncNow();
        }, true)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  number: { fontVariant: ['tabular-nums'] },
  line: { flexDirection: 'row', alignItems: 'center', paddingRight: space.s },
  name: { flex: 1, minHeight: TOUCH + space.l, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: space.l, paddingVertical: space.m },
});
