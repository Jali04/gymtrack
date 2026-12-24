import { gunzipSync, strFromU8 } from 'fflate';
import { useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView } from 'react-native';

import { readBackup, toBackup, toCsv, type Backup } from '../core/backup';
import { dayKey } from '../core/ease';
import { pickFile, shareFile } from '../lib/files';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { accountRest, freshLibrary, syncSoon } from '../state/account';
import { backupOf, fullLibrary, getState, importBackup, langOf } from '../state/store';
import { storage } from '../state/storage';
import { confirm, notice } from '../ui/dialogs';
import { Group, Row, Text } from '../ui/kit';
import { space } from '../ui/theme';

const MAX_BYTES = 200e6;
const parse = (bytes: Uint8Array) => {
  // Am Ende einer gzip-Datei steht, wie groß sie ausgepackt ist.
  const size = bytes[0] === 0x1f ? new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 4, 4).getUint32(0, true) : bytes.length;
  if (size > MAX_BYTES) throw new Error('too big');
  // Die Web-App packt ihre Dateien mit gzip.
  const text = strFromU8(bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).replace(/^\uFEFF/, '');
  return JSON.parse(text) as { progressPics?: unknown[]; account?: { progress_pics?: unknown[] } };
};
const nextFrame = () => new Promise((done) => setTimeout(done, 50));

/** Alles als Datei mitnehmen oder aus einer Datei holen, mit und ohne Konto */
export default function YourData() {
  const [busy, setBusy] = useState<'backup' | 'csv' | 'load' | null>(null);
  const run = (what: NonNullable<typeof busy>, job: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(what);
    AccessibilityInfo.announceForAccessibility(t('preparing'));
    // Erst den Kreis zeigen: Ein langer Verlauf braucht einen Moment.
    await nextFrame();
    try {
      await job();
    } finally {
      setBusy(null);
    }
  };
  // Auf das Teilen-Menü nicht warten: iOS meldet nicht jeden Abbruch zurück.
  const share = (name: string, text: string) => void shareFile(name, text).catch(() => notice(t('exportFailed')));

  const save = run('backup', async () => {
    const { scope } = getState();
    const account = await accountRest();
    // Inzwischen abgemeldet oder ein anderes Konto: nichts vermischen.
    if (getState().scope !== scope) return;
    const text = JSON.stringify(toBackup(backupOf(getState()), { account, device: storage.others(scope) }));
    const send = () => share(`DSCPLN-${dayKey(Date.now())}.json`, text);
    if (account === null) confirm(t('exportPartly'), t('exportPartlyBody'), t('saveAnyway'), send);
    else send();
  });
  const table = run('csv', async () => {
    const library = fullLibrary(getState());
    if (!library.workouts.length) return notice(t('noWorkoutsYet'));
    share(`DSCPLN-${dayKey(Date.now())}.csv`, toCsv(library, langOf(getState())));
  });
  const load = run('load', async () => {
    const bytes = await pickFile().catch(() => 'failed' as const);
    if (!bytes) return;
    if (bytes === 'failed') return notice(t('loadFailed'));
    let backup: Backup | null = null;
    let hasMore = false;
    try {
      const raw = parse(bytes);
      backup = readBackup(raw);
      const plans = fullLibrary(getState()).meal_plans ?? [];
      const muscles = fullLibrary(getState()).profile.settings.customMuscles ?? [];
      hasMore = !!backup?.library.profile.settings.customMuscles?.some((x) => !muscles.some((y) => y.id === x.id)) || !!(raw.progressPics ?? raw.account?.progress_pics)?.length || !!backup?.library.meal_plans?.some((x) => !plans.some((y) => y.id === x.id));
    } catch {
      // Kein JSON oder beschädigt
    }
    if (!backup) return notice(t('notABackup'), t('notABackupBody'));
    const found = backup;
    const { scope } = getState();
    const at = await freshLibrary();
    if (at == null) return notice(t('loadOffline'), t('loadOfflineBody'));
    confirm(t('loadTitle'), t('loadBody', { workouts: found.library.workouts.length, templates: found.library.templates.length }), t('loadIt'), () => {
      if (getState().scope !== scope) return;
      const n = importBackup(found, at);
      haptic.success();
      syncSoon();
      notice(n > 0 ? t('loadDone', { n }) : t('loadNothing'), hasMore ? t('loadNoPhotos') : undefined);
    });
  });

  const spinner = <ActivityIndicator accessibilityLabel={t('preparing')} />;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.xl }}>
      <Group>
        <Row first icon="square.and.arrow.up.fill" title={t('saveBackup')} detail={t('saveBackupHint')} onPress={() => void save()} right={busy === 'backup' ? spinner : undefined} />
        <Row icon="tablecells" title={t('saveCsv')} detail={t('saveCsvHint')} onPress={() => void table()} right={busy === 'csv' ? spinner : undefined} />
      </Group>
      <Group>
        <Row first icon="square.and.arrow.down.fill" title={t('loadBackup')} detail={t('loadBackupHint')} onPress={() => void load()} right={busy === 'load' ? spinner : undefined} />
      </Group>
      <Text variant="small" color="muted" style={{ marginHorizontal: space.l }}>{t('dataWarning')}</Text>
    </ScrollView>
  );
}
