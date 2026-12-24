import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Share, StyleSheet, View } from 'react-native';

import { env, isDev } from '../lib/env';
import { haptic } from '../lib/haptics';
import { locale, t, type TextKey } from '../lib/i18n';
import { claudeAccess, disconnectApp, type ConnectedApp } from '../state/account';
import { GUEST } from '../state/storage';
import { useApp } from '../state/store';
import { confirm } from '../ui/dialogs';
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

/** Fragen, Verbinden und Trennen an einem Ort. Die App selbst schickt nichts an Claude. */
export default function ClaudePage() {
  const guest = useApp((s) => s.scope === GUEST);
  // undefined = lädt, null = nicht erreichbar
  const [apps, setApps] = useState<ConnectedApp[] | null | undefined>(undefined);
  const load = useCallback(async () => {
    setApps(undefined);
    setApps(await claudeAccess());
  }, []);
  useEffect(() => {
    if (!guest) void claudeAccess().then(setApps);
  }, [guest]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl }}>
      <View style={{ gap: space.s }}>
        <Text>{t('claudeIntro')}</Text>
        <Text variant="small" color="muted">{t('claudePrivacy')}</Text>
      </View>
      {guest ? (
        <Card>
          <Text variant="headline">{t('claudeNeedsAccount')}</Text>
          <Text color="muted">{t('claudeNeedsAccountBody')}</Text>
          {env.supabase && <Button label={t('signInOrCreate')} onPress={() => router.push('/sign-in')} />}
        </Card>
      ) : apps === undefined ? <ActivityIndicator /> : (
        <>
          {apps === null && (
            <Card>
              <Text color="muted">{t('claudeOffline')}</Text>
              <Button kind="secondary" label={t('tryAgain')} onPress={() => void load()} />
            </Card>
          )}
          {!!apps?.length && <Questions />}
          {!!apps?.length && <Connected apps={apps} onChange={() => void load()} />}
          {!apps?.length && <Connect />}
          {!!apps && !apps.length && <Button kind="plain" label={t('claudeCheck')} onPress={() => void load()} />}
        </>
      )}
    </ScrollView>
  );
}

function Questions() {
  const ask = (text: TextKey) => {
    const question = `${t(text)}\n\n${t('useConnector')}`;
    // Übernimmt Claude die Frage nicht aus dem Link, lässt sie sich einfügen.
    void Clipboard.setStringAsync(question).catch(() => {});
    void Linking.openURL(`https://claude.ai/new?q=${encodeURIComponent(question)}`);
  };
  return (
    <View style={{ gap: space.s }}>
      <Group title={t('askClaude')}>
        {QUESTIONS.map(([icon, title, text], i) => (
          <Row key={title} first={i === 0} icon={icon} title={t(title)} detail={t(text)} onPress={() => ask(text)} />
        ))}
      </Group>
      <Text variant="small" color="muted" style={{ marginHorizontal: space.l }}>{t('askClaudeHint')}</Text>
    </View>
  );
}

function Connected({ apps, onChange }: { apps: ConnectedApp[]; onChange: () => void }) {
  const [failed, setFailed] = useState(false);
  const disconnect = (app: ConnectedApp) =>
    confirm(t('disconnectTitle', { name: app.name }), t('disconnectBody'), t('disconnect'), () => void (async () => {
      const ok = await disconnectApp(app.id);
      setFailed(!ok);
      if (!ok) return;
      haptic.success();
      onChange();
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
      {failed && <Text color="danger" style={{ padding: space.l }}>{t('claudeOffline')}</Text>}
    </Group>
  );
}

function Connect() {
  const c = useColors();
  const [copied, setCopied] = useState(false);
  if (isDev || !env.supabase) return <Card><Text color="muted">{t('claudeDev')}</Text></Card>;
  const address = `${env.supabase.url}/functions/v1/mcp`;
  const copy = async () => {
    await Clipboard.setStringAsync(address);
    haptic.success();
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
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  address: { padding: space.m, borderRadius: radius.field, overflow: 'hidden' },
});
