import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Keyboard, Linking, Share, StyleSheet, TextInput, View } from 'react-native';

import { env, isDev, legalUrls } from '../../lib/env';
import { haptic } from '../../lib/haptics';
import { locale, t, type TextKey } from '../../lib/i18n';
import { claudeAccess, disconnectApp, syncNow, type ConnectedApp } from '../../state/account';
import { GUEST, storage } from '../../state/storage';
import { getState, langOf, useApp } from '../../state/store';
import { confirm, notice } from '../../ui/dialogs';
import { Button, Card, Group, Row, Text, type IconName } from '../../ui/kit';
import { Screen } from '../../ui/Screen';
import { radius, space, useColors } from '../../ui/theme';

const QUESTIONS: [IconName, TextKey, TextKey][] = [
  ['calendar', 'askWeek', 'askWeekText'],
  ['chart.line.uptrend.xyaxis', 'askProgress', 'askProgressText'],
  ['list.bullet', 'askPlan', 'askPlanText'],
  ['dumbbell.fill', 'askMuscles', 'askMusclesText'],
  ['figure.mixed.cardio', 'askSport', 'askSportText'],
  ['leaf.fill', 'askComeback', 'askComebackText'],
  ['pills.fill', 'askSupplements', 'askSupplementsText'],
  ['fork.knife', 'askNutrition', 'askNutritionText'],
];

/** Eigener Zustand je Konto: Fragen und Verbindungen des einen erscheinen nie beim anderen. */
export default function ClaudeScreen() {
  const scope = useApp((s) => s.scope);
  return <ClaudePage key={scope} scope={scope} />;
}

/** Fragen, Verbinden und Trennen an einem Ort. Die App schickt keine Einträge an Claude, nur die angetippte oder selbst geschriebene Frage im Link. */
function ClaudePage({ scope }: { scope: string }) {
  const guest = scope === GUEST;
  const sync = useApp((s) => s.sync);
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
    // Beim Wischen zum nächsten Tab bliebe die Tastatur sonst stehen.
    return () => Keyboard.dismiss();
  }, [guest]));
  // Ohne Antwort gilt der letzte bekannte Stand, damit die Fragen auch ohne Netz da sind.
  const connected = apps ? apps.length > 0 : !guest && !isDev && storage.claude(scope);

  return (
    <Screen title={t('askClaude')} form>
      {isDev && <Card><Text color="muted">{t('claudeDev')}</Text></Card>}
      {!connected && <About />}
      {isDev ? <Questions off /> : guest ? (
        <Card>
          <Text variant="headline">{t('claudeNeedsAccount')}</Text>
          <Text color="muted">{t('claudeNeedsAccountBody')}</Text>
          {env.supabase && <Button label={t('signInOrCreate')} onPress={() => router.push('/sign-in')} />}
        </Card>
      ) : (
        <>
          {apps === undefined && !connected && <ActivityIndicator />}
          {sync === 'expired' ? (
            <Card>
              <Text color="muted">{t('sessionExpired')}</Text>
              <Button label={t('signIn')} onPress={() => router.push('/sign-in')} />
            </Card>
          ) : apps === null && (
            <Card>
              <Text color="muted">{t('claudeOffline')}</Text>
              <Button kind="secondary" label={t('tryAgain')} busy={checking} onPress={() => void load()} />
            </Card>
          )}
          {/* Ohne Einwilligung bekommt Claude keine Daten, jede Frage liefe ins Leere. */}
          {(apps || connected) && sync === 'consent' && (
            <Card>
              <Text color="muted">{t('claudeConsent')}</Text>
              <Button label={t('consentTitle')} onPress={() => router.push('/consent')} />
            </Card>
          )}
          {connected && sync !== 'consent' && <Waiting offline={apps === null || sync === 'expired'} />}
          {connected && <Questions off={apps === null || sync === 'consent'} />}
          {!!apps?.length && <Connected apps={apps} onChange={(id) => setApps((now) => now?.filter((x) => x.id !== id) ?? now)} />}
          {!!apps && sync !== 'consent' && (!apps.length || setup) && <Connect />}
          {!!apps?.length && !setup && sync !== 'consent' && <Button kind="plain" label={t('connectClaude')} onPress={() => setSetup(true)} />}
          {!!apps && !apps.length && sync !== 'consent' && <Button kind="plain" label={t('claudeCheck')} busy={checking} onPress={() => void load()} />}
        </>
      )}
      {connected && <About />}
    </Screen>
  );
}

/** Wer Claude ist und was er sieht. Vor dem Verbinden steht es oben, danach unter den Fragen. */
function About() {
  const lang = useApp(langOf);
  return (
    <View style={{ gap: space.s }}>
      <Text>{t('claudeIntro')}</Text>
      <Text variant="small" color="muted">{t('claudePrivacy')}</Text>
      <Button kind="plain" label={t('privacy')} onPress={() => void Linking.openURL(legalUrls(lang).claude)} />
    </View>
  );
}

/** Claude liest aus dem Konto. Was nur auf dem Handy liegt, fehlt in seiner Antwort. */
function Waiting({ offline }: { offline: boolean }) {
  const n = useApp((s) => new Set([...s.localWorkouts, ...s.edits.filter((e) => e.table === 'workouts')].map((x) => x.id)).size);
  const busy = useApp((s) => s.sync === 'syncing');
  if (!n) return null;
  const upload = async () => {
    await syncNow();
    if (getState().sync === 'failed') notice(t('syncFailed'));
  };
  return (
    <Card>
      <Text color="muted">{n === 1 ? t('claudeOneWaiting') : t('claudeWaiting', { n })}</Text>
      {!offline && <Button kind="secondary" label={t('syncNow')} busy={busy} onPress={() => void upload()} />}
    </Card>
  );
}

/** So lang darf die eigene Frage sein: Sie muss noch in den Link passen. */
const QUESTION_MAX = 1000;
const CLIPBOARD_MS = 10 * 60_000;

/** `off`: ansehen und schreiben geht, senden nicht */
function Questions({ off }: { off: boolean }) {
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
    <View style={{ gap: space.l }}>
      <Text variant="small" color="muted">{t('askClaudeHint')}</Text>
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
          onSubmitEditing={() => { if (own.trim() && !off) ask(own.trim()); }}
          maxLength={QUESTION_MAX}
          maxFontSizeMultiplier={1.6}
          style={[styles.question, { backgroundColor: c.field, color: c.text }]}
        />
        <Button label={t('askOwn')} icon="text.bubble.fill" disabled={off || !own.trim()} onPress={() => ask(own.trim())} />
      </Card>
      <Group title={t('readyQuestions')}>
        {QUESTIONS.map(([icon, title, text], i) => (
          <Row key={title} first={i === 0} icon={icon} title={t(title)} detail={t(text)} disabled={off} onPress={() => ask(t(text))} />
        ))}
      </Group>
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
