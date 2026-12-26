import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Linking, ScrollView, Share, StyleSheet, TextInput, View } from 'react-native';

import { env, isDev, legalUrls } from '../lib/env';
import { haptic } from '../lib/haptics';
import { locale, t, type TextKey } from '../lib/i18n';
import { claudeAccess, disconnectApp, type ConnectedApp } from '../state/account';
import { GUEST } from '../state/storage';
import { langOf, useApp } from '../state/store';
import { confirm, notice } from '../ui/dialogs';
import { Button, Card, Group, Row, Text, type IconName } from '../ui/kit';
import { radius, space, useColors } from '../ui/theme';

const QUESTIONS: [IconName, TextKey, TextKey][] = [
  ['calendar', 'askWeek', 'askWeekText'],
  ['chart.line.uptrend.xyaxis', 'askProgress', 'askProgressText'],
  ['list.bullet', 'askPlan', 'askPlanText'],
  ['leaf.fill', 'askComeback', 'askComebackText'],
  ['pills.fill', 'askSupplements', 'askSupplementsText'],
  ['fork.knife', 'askNutrition', 'askNutritionText'],
];

/** Fragen, Verbinden und Trennen an einem Ort. Die App schickt keine Einträge an Claude, nur die angetippte oder selbst geschriebene Frage im Link. */
export default function ClaudePage() {
  const guest = useApp((s) => s.scope === GUEST);
  const sync = useApp((s) => s.sync);
  const lang = useApp(langOf);
  const [setup, setSetup] = useState(false);
  const [checking, setChecking] = useState(false);
  // undefined = lädt, null = nicht erreichbar
  const [apps, setApps] = useState<ConnectedApp[] | null | undefined>(undefined);
  const load = async () => {
    setChecking(true);
    const found = await claudeAccess();
    setApps(found);
    setChecking(false);
    if (found && !found.length) notice(t('notConnected'), t('notConnectedBody'));
  };
  // Bei jeder Rückkehr neu, etwa nach dem Anmelden oder Verbinden.
  useFocusEffect(useCallback(() => {
    if (!guest && !isDev) void claudeAccess().then(setApps);
  }, [guest]));

  return (
    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl }}>
      <View style={{ gap: space.s }}>
        <Text>{t('claudeIntro')}</Text>
        <Text variant="small" color="muted">{t('claudePrivacy')}</Text>
        <Button kind="plain" label={t('privacy')} onPress={() => void Linking.openURL(legalUrls(lang).claude)} />
      </View>
      {isDev ? <Card><Text color="muted">{t('claudeDev')}</Text></Card> : guest ? (
        <Card>
          <Text variant="headline">{t('claudeNeedsAccount')}</Text>
          <Text color="muted">{t('claudeNeedsAccountBody')}</Text>
          {env.supabase && <Button label={t('signInOrCreate')} onPress={() => router.push('/sign-in')} />}
        </Card>
      ) : apps === undefined ? <ActivityIndicator /> : (
        <>
          {apps === null && (sync === 'expired' ? (
            <Card>
              <Text color="muted">{t('sessionExpired')}</Text>
              <Button label={t('signIn')} onPress={() => router.push('/sign-in')} />
            </Card>
          ) : (
            <Card>
              <Text color="muted">{t('claudeOffline')}</Text>
              <Button kind="secondary" label={t('tryAgain')} busy={checking} onPress={() => void load()} />
            </Card>
          ))}
          {!!apps?.length && <Questions />}
          {!!apps?.length && <Connected apps={apps} onChange={(id) => setApps((now) => now?.filter((x) => x.id !== id) ?? now)} />}
          {!!apps && sync === 'consent' && (
            <Card>
              <Text color="muted">{t('claudeConsent')}</Text>
              <Button label={t('consentTitle')} onPress={() => router.push('/consent')} />
            </Card>
          )}
          {!!apps && sync !== 'consent' && (!apps.length || setup) && <Connect />}
          {!!apps?.length && !setup && sync !== 'consent' && <Button kind="plain" label={t('connectClaude')} onPress={() => setSetup(true)} />}
          {!!apps && !apps.length && sync !== 'consent' && <Button kind="plain" label={t('claudeCheck')} busy={checking} onPress={() => void load()} />}
        </>
      )}
    </ScrollView>
  );
}

/** So lang darf die eigene Frage sein: Sie muss noch in den Link passen. */
const QUESTION_MAX = 1000;
const CLIPBOARD_MS = 10 * 60_000;

function Questions() {
  const c = useColors();
  const [own, setOwn] = useState('');
  const ask = (text: string) => {
    const question = `${text}\n\n${t('useConnector')}`;
    // Übernimmt Claude die Frage nicht aus dem Link, lässt sie sich einfügen.
    // Sie kann Privates enthalten: nur auf diesem Gerät und nur kurz.
    void Clipboard.setStringAsync(question, { ios: { localOnly: true, expiresAt: new Date(Date.now() + CLIPBOARD_MS) }, android: { isSensitive: true } }).catch(() => {});
    Linking.openURL(`https://claude.ai/new?q=${encodeURIComponent(question)}`).catch(() => notice(t('askFailed')));
  };
  return (
    <View style={{ gap: space.s }}>
      <Text variant="small" color="muted" style={{ marginHorizontal: space.l }}>{t('askClaudeHint')}</Text>
      <Group title={t('askClaude')}>
        {QUESTIONS.map(([icon, title, text], i) => (
          <Row key={title} first={i === 0} icon={icon} title={t(title)} detail={t(text)} onPress={() => ask(t(text))} />
        ))}
      </Group>
      <Card>
        <TextInput
          value={own}
          onChangeText={setOwn}
          placeholder={t('ownQuestionExample')}
          accessibilityLabel={t('ownQuestion')}
          placeholderTextColor={c.muted}
          multiline
          // Der Knopf liegt beim Tippen hinter der Tastatur, deshalb schickt auch sie ab.
          returnKeyType="send"
          submitBehavior="blurAndSubmit"
          onSubmitEditing={() => { if (own.trim()) ask(own.trim()); }}
          maxLength={QUESTION_MAX}
          maxFontSizeMultiplier={1.6}
          style={[styles.question, { backgroundColor: c.field, color: c.text }]}
        />
        <Button label={t('askOwn')} icon="text.bubble.fill" disabled={!own.trim()} onPress={() => ask(own.trim())} />
      </Card>
    </View>
  );
}

function Connected({ apps, onChange }: { apps: ConnectedApp[]; onChange: (id: string) => void }) {
  const disconnect = (app: ConnectedApp) =>
    confirm(t('disconnectTitle', { name: app.name }), t('disconnectBody'), t('disconnect'), () => void (async () => {
      const ok = await disconnectApp(app.id);
      if (!ok) return notice(t('claudeOffline'));
      haptic.success();
      AccessibilityInfo.announceForAccessibility(t('disconnected'));
      onChange(app.id);
    })(), true);
  return (
    <Group title={t('connectedApps')}>
      {apps.map((app, i) => (
        <Row
          key={app.id}
          first={i === 0}
          icon="link"
          quiet
          title={app.name}
          detail={app.since ? t('connectedSince', { date: new Date(app.since).toLocaleDateString(locale(), { dateStyle: 'medium' }) }) : undefined}
          onPress={() => disconnect(app)}
          right={<Text variant="headline" color="danger">{t('disconnect')}</Text>}
        />
      ))}
    </Group>
  );
}

function Connect() {
  const c = useColors();
  const [copied, setCopied] = useState(false);
  if (!env.supabase) return null;
  const address = `${env.supabase.url}/functions/v1/mcp`;
  const copy = async () => {
    if (!await Clipboard.setStringAsync(address).catch(() => false)) return;
    haptic.success();
    AccessibilityInfo.announceForAccessibility(t('copied'));
    setCopied(true);
  };
  return (
    <Card style={{ gap: space.l }}>
      <View style={{ gap: space.xs }}>
        <Text variant="title" accessibilityRole="header">{t('connectClaude')}</Text>
        <Text color="muted">{t('connectClaudeBody')}</Text>
      </View>
      {(['connectStep1', 'connectStep2', 'connectStep3'] as const).map((step, i) => (
        <View key={step} accessible style={{ flexDirection: 'row', gap: space.m }}>
          <View style={[styles.number, { backgroundColor: c.field }]}><Text variant="label" color="accentText">{i + 1}</Text></View>
          <Text style={{ flex: 1 }}>{t(step)}</Text>
        </View>
      ))}
      <Text selectable variant="small" style={[styles.address, { backgroundColor: c.field }]}>{address}</Text>
      <Button label={t('shareAddress')} icon="square.and.arrow.up.fill" onPress={() => void Share.share({ message: address }).catch(() => {})} />
      <Button kind="secondary" label={t(copied ? 'copied' : 'copyAddress')} icon={copied ? 'checkmark' : undefined} onPress={() => void copy()} />
      <Text variant="small" color="muted">{t('connectThenHere')}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  question: { minHeight: 88, borderRadius: radius.field, borderCurve: 'continuous', padding: space.m, fontSize: 17, textAlignVertical: 'top' },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  address: { padding: space.m, borderRadius: radius.field, overflow: 'hidden' },
});
