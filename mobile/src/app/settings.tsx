import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, ScrollView, Switch, View } from 'react-native';

import { clock } from '../core/format';
import { env, legalUrls } from '../lib/env';
import { locale, t } from '../lib/i18n';
import { notificationsAllowed } from '../lib/rest-notification';
import { syncNow } from '../state/account';
import { GUEST } from '../state/storage';
import {
  adoptGuest, appearanceOf, langOf, ownRestSecOf, pendingEdits, restEnabledOf, restSoundOf, showsEffort, showsModeFrame, showsProteinWeek, unitOf, updatePrefs, useApp,
} from '../state/store';
import { confirm, menu } from '../ui/dialogs';
import { Group, Row, Text } from '../ui/kit';
import { Segments } from '../ui/Segments';
import { space, useColors } from '../ui/theme';

const build = Constants.expoConfig?.ios?.buildNumber;

export default function SettingsScreen() {
  const c = useColors();
  const lang = useApp(langOf);
  const design = useApp(appearanceOf);
  const unit = useApp(unitOf);
  const rest = useApp(ownRestSecOf);
  const timer = useApp(restEnabledOf);
  const sound = useApp(restSoundOf);
  const effort = useApp(showsEffort);
  const frame = useApp(showsModeFrame);
  const protein = useApp(showsProteinWeek);
  const [allowed, setAllowed] = useState(true);
  useFocusEffect(useCallback(() => void notificationsAllowed().then(setAllowed), []));

  const toggle = (value: boolean, label: string, onChange: (v: boolean) => void) => (
    <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: c.accentText }} />
  );
  const value = (text: string) => <Text color="muted" style={{ flexShrink: 1, textAlign: 'right' }}>{text}</Text>;

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl }}>
      <Account />
      <Group title={t('workout')}>
        <Row first icon="timer" quiet title={t('restTimer')} detail={t('restTimerHint')} right={toggle(timer, t('restTimer'), (restTimer) => updatePrefs({ restTimer }))} />
        {timer && <Row icon="pause.fill" quiet title={t('restLength')} right={value(rest ? clock(rest) : t('restAuto'))} onPress={() => router.push('/rest')} />}
        {timer && <Row icon="speaker.wave.2.fill" quiet title={t('restSound')} right={toggle(sound, t('restSound'), (restSound) => updatePrefs({ restSound }))} />}
        <Row
          icon="flame.fill"
          quiet
          title={t('effort')}
          right={toggle(effort, t('effort'), (v) => updatePrefs({ effort: v }))}
        />
        <Row icon="scalemass.fill" quiet title={t('unit')} right={value(unit)} onPress={() => updatePrefs({ unit: unit === 'kg' ? 'lbs' : 'kg' })} />
        <Row icon="leaf.fill" quiet title={t('modeFrame')} detail={t('modeFrameHint')} right={toggle(frame, t('modeFrame'), (modeFrame) => updatePrefs({ modeFrame }))} />
        <Row icon="music.note" quiet title={t('music')} detail={t('musicHint')} onPress={() => router.push('/music')} />
        {!allowed && (
          <Row
            icon="bell.slash.fill"
            quiet
            title={t('notificationsOff')}
            detail={t('notificationsOffBody')}
            onPress={() => void Linking.openSettings()}
            right={<Text variant="headline" color="accentText">{t('openSettings')}</Text>}
          />
        )}
      </Group>
      <Group title={t('tabNutrition')}>
        <Row first icon="fork.knife" quiet title={t('proteinWeek')} detail={t('proteinWeekHint')} right={toggle(protein, t('proteinWeek'), (on) => updatePrefs({ proteinWeek: on }))} />
      </Group>
      <Group title={t('display')}>
        <Row
          first
          icon="circle.lefthalf.filled"
          quiet
          title={t('design')}
          detail={t('designHint')}
        />
        {/* Kein Menü von iOS: Solange es zugeht, übernimmt die Statusleiste die neue Farbe nicht. */}
        <View style={{ paddingHorizontal: space.l, paddingBottom: space.m }}>
          <Segments
            options={[['auto', t('designAuto')], ['light', t('designLight')], ['dark', t('designDark')]]}
            value={design}
            onChange={(next) => updatePrefs({ appearance: next === 'auto' ? undefined : next })}
            label={t('design')}
            hint={t('design')}
          />
        </View>
        <Row
          icon="globe"
          quiet
          title={t('language')}
          right={value(lang === 'de' ? 'Deutsch' : 'English')}
          onPress={() => menu(t('language'), [
            { label: 'Deutsch', onPress: () => updatePrefs({ lang: 'de' }) },
            { label: 'English', onPress: () => updatePrefs({ lang: 'en' }) },
          ])}
        />
      </Group>
      <Group title={t('about')}>
        <Row first icon="questionmark.circle.fill" quiet title={t('help')} onPress={() => router.push('/help')} />
        <Row icon="hand.raised.fill" quiet title={t('privacy')} onPress={() => void Linking.openURL(legalUrls(lang).privacy)} />
        <Row icon="doc.text.fill" quiet title={t('imprint')} onPress={() => void Linking.openURL(legalUrls(lang).imprint)} />
        <Row icon="fork.knife" quiet title={t('foodData')} detail="Open Food Facts, ODbL 1.0" onPress={() => void Linking.openURL('https://opendatacommons.org/licenses/odbl/1-0/')} />
        <Row icon="text.book.closed.fill" quiet title={t('licenses')} onPress={() => router.push('/licenses')} />
        <Row icon="info.circle.fill" quiet title={t('version')} right={value(`${Constants.expoConfig?.version}${env.variant === 'production' ? (build ? ` (${build})` : '') : ' Dev'}`)} />
      </Group>
      <Text variant="small" color="muted" style={{ textAlign: 'center' }}>{`${t('disclaimer')}\n\n© ${new Date().getFullYear()} DSCPLN. ${t('allRights')}`}</Text>
    </ScrollView>
  );
}

function Account() {
  const guest = useApp((s) => s.scope === GUEST);
  const email = useApp((s) => s.email);
  const sync = useApp((s) => s.sync);
  const lastSync = useApp((s) => s.lastSync);
  const pending = useApp((s) => s.localWorkouts.length + pendingEdits(s));
  const waiting = useApp((s) => s.guestWaiting);

  if (guest) {
    return (
      <Group title={t('account')}>
        {env.supabase
          ? <Row first icon="person.crop.circle.fill" quiet title={t('signInOrCreate')} detail={t('noAccountBody')} onPress={() => router.push('/sign-in')} />
          : <Row first icon="person.crop.circle.fill" quiet title={t('noAccount')} detail={t('devLocal')} />}
        <Row icon="doc.text.fill" quiet title={t('yourData')} detail={t('yourDataRow')} onPress={() => router.push('/data')} />
      </Group>
    );
  }

  const when = lastSync
    ? t('syncedAt', { when: new Date(lastSync).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) })
    : t('never');
  const detail = {
    idle: when, syncing: t('syncing'), failed: t('syncFailed'), consent: t('syncConsent'), expired: t('sessionExpired'),
  }[sync];
  const repair = () => {
    if (sync === 'consent') router.push('/consent');
    else if (sync === 'expired') router.push('/sign-in');
    else void syncNow();
  };
  const adoptTitle = waiting === 1 ? t('adoptOne') : t('adopt', { n: waiting });

  return (
    <Group title={t('account')}>
      <Row first icon="person.crop.circle.fill" quiet title={email ?? t('account')} detail={t('accountRow')} onPress={() => router.push('/account')} />
      <Row
        icon="arrow.triangle.2.circlepath"
        quiet
        title={t('syncNow')}
        detail={pending ? `${detail}\n${t('pendingUploads', { n: pending })}` : detail}
        onPress={sync === 'syncing' ? undefined : repair}
      />
      {waiting > 0 && lastSync != null && (
        <Row
          icon="square.and.arrow.up.fill"
          quiet
          title={adoptTitle}
          detail={t('adoptBody')}
          onPress={() => confirm(adoptTitle, t('adoptBody'), t('adoptConfirm'), () => {
            adoptGuest();
            void syncNow();
          })}
        />
      )}
      <Row icon="doc.text.fill" quiet title={t('yourData')} detail={t('yourDataRow')} onPress={() => router.push('/data')} />
    </Group>
  );
}
