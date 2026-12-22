import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Switch } from 'react-native';

import { clock } from '../../core/format';
import { env, legalUrls } from '../../lib/env';
import { locale, t } from '../../lib/i18n';
import { notificationsAllowed } from '../../lib/rest-notification';
import { signOut, syncNow } from '../../state/account';
import { GUEST } from '../../state/storage';
import {
  adoptGuestWorkouts, guestWorkouts, langOf, restSecOf, restSoundOf, showsEffort, unitOf, updatePrefs, useApp,
} from '../../state/store';
import { confirm, menu, notice } from '../../ui/dialogs';
import { DevBadge } from '../../ui/DevBadge';
import { Group, Row, Text } from '../../ui/kit';
import { Screen } from '../../ui/Screen';
import { useColors } from '../../ui/theme';

const REST_CHOICES = [60, 90, 120, 150, 180, 240];

export default function SettingsScreen() {
  const c = useColors();
  const lang = useApp(langOf);
  const unit = useApp(unitOf);
  const rest = useApp(restSecOf);
  const sound = useApp(restSoundOf);
  const effort = useApp(showsEffort);
  const rir = useApp((s) => !!s.library.profile.settings.rir);
  const [allowed, setAllowed] = useState(true);
  useFocusEffect(useCallback(() => void notificationsAllowed().then(setAllowed), []));

  const toggle = (value: boolean, label: string, onChange: (v: boolean) => void) => (
    <Switch value={value} onValueChange={onChange} accessibilityLabel={label} trackColor={{ true: c.accentText }} />
  );
  const value = (text: string) => <Text color="muted">{text}</Text>;

  return (
    <Screen title={t('tabSettings')} right={<DevBadge />}>
      <Account />
      <Group title={t('workout')}>
        <Row
          first
          title={t('restLength')}
          right={value(clock(rest))}
          onPress={() => menu(t('restLength'), REST_CHOICES.map((sec) => ({ label: clock(sec), onPress: () => updatePrefs({ restSec: sec }) })))}
        />
        <Row title={t('restSound')} right={toggle(sound, t('restSound'), (restSound) => updatePrefs({ restSound }))} />
        <Row
          title={t(rir ? 'effortRir' : 'effort')}
          right={toggle(effort, t(rir ? 'effortRir' : 'effort'), (v) => updatePrefs({ effort: v }))}
        />
        <Row title={t('unit')} right={value(unit)} onPress={() => updatePrefs({ unit: unit === 'kg' ? 'lbs' : 'kg' })} />
        {!allowed && (
          <Row
            title={t('notificationsOff')}
            detail={t('notificationsOffBody')}
            onPress={() => void Linking.openSettings()}
            right={<Text variant="headline" color="accentText">{t('openSettings')}</Text>}
          />
        )}
      </Group>
      <Group title={t('about')}>
        <Row
          first
          title={t('language')}
          right={value(lang === 'de' ? 'Deutsch' : 'English')}
          onPress={() => menu(t('language'), [
            { label: 'Deutsch', onPress: () => updatePrefs({ lang: 'de' }) },
            { label: 'English', onPress: () => updatePrefs({ lang: 'en' }) },
          ])}
        />
        <Row title={t('privacy')} onPress={() => void Linking.openURL(legalUrls.privacy)} />
        <Row title={t('imprint')} onPress={() => void Linking.openURL(legalUrls.imprint)} />
        <Row title={t('version')} right={value(`${Constants.expoConfig?.version}${env.variant === 'production' ? '' : ' Dev'}`)} />
      </Group>
      <Text variant="small" color="muted" style={{ textAlign: 'center' }}>{t('disclaimer')}</Text>
    </Screen>
  );
}

function Account() {
  const guest = useApp((s) => s.scope === GUEST);
  const email = useApp((s) => s.email);
  const sync = useApp((s) => s.sync);
  const lastSync = useApp((s) => s.lastSync);
  const pending = useApp((s) => s.localWorkouts.length);
  const running = useApp((s) => !!s.current);
  const waiting = guestWorkouts().length;

  if (guest) {
    return (
      <Group title={t('account')}>
        {env.supabase
          ? <Row first title={t('signIn')} detail={t('noAccountBody')} onPress={() => router.push('/sign-in')} />
          : <Row first title={t('noAccount')} detail={t('devLocal')} />}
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
  const askSignOut = () => {
    if (running) return notice(t('finishFirst'));
    const body = pending === 0 ? t('signOutBody') : pending === 1 ? t('signOutPendingOne') : t('signOutPending', { n: pending });
    confirm(t('signOutTitle'), body, t('signOut'), () => void signOut(), true);
  };
  const adoptTitle = waiting === 1 ? t('adoptOne') : t('adopt', { n: waiting });

  return (
    <Group title={t('account')}>
      <Row first title={email ?? t('account')} />
      <Row
        title={t('syncNow')}
        detail={pending ? `${detail}\n${t('pendingUploads', { n: pending })}` : detail}
        onPress={sync === 'syncing' ? undefined : repair}
      />
      {waiting > 0 && lastSync != null && (
        <Row
          title={adoptTitle}
          detail={t('adoptBody')}
          onPress={() => confirm(adoptTitle, t('adoptBody'), t('adoptConfirm'), () => {
            adoptGuestWorkouts();
            void syncNow();
          })}
        />
      )}
      <Row title={t('signOut')} danger onPress={askSignOut} />
    </Group>
  );
}
