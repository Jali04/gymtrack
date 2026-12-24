import { gunzipSync, strFromU8 } from 'fflate';
import { useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';

import { readBackup, toBackup, toCsv, type Backup } from '../core/backup';
import { dayKey } from '../core/ease';
import { pickFile, shareFile } from '../lib/files';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { accountRest, syncSoon } from '../state/account';
import { backupOf, fullLibrary, getState, importBackup, isReady, langOf } from '../state/store';
import { confirm, notice } from '../ui/dialogs';
import { Group, Row, Text } from '../ui/kit';
import { space } from '../ui/theme';

const parse = (bytes: Uint8Array) => {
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
    if (!isReady(getState())) return notice(t('loadWait'));
    setBusy(what);
    // Erst den Kreis zeigen: Ein langer Verlauf braucht einen Moment.
    await nextFrame();
    try {
      await job();
    } finally {
      setBusy(null);
    }
  };
  const failed = () => notice(t('exportFailed'));

  const save = run('backup', async () => {
    const rest = await accountRest();
    await shareFile(`DSCPLN-${dayKey(Date.now())}.json`, JSON.stringify(toBackup(backupOf(getState()), rest))).then(() => {
      if (rest === null) notice(t('exportPartly'), t('exportPartlyBody'));
    }, failed);
  });
  const table = run('csv', async () => {
    const library = fullLibrary(getState());
    if (!library.workouts.length) return notice(t('noWorkoutsYet'));
    await shareFile(`DSCPLN-${dayKey(Date.now())}.csv`, toCsv(library, langOf(getState()))).catch(failed);
  });
  const load = run('load', async () => {
    const bytes = await pickFile().catch(() => null);
    if (!bytes) return;
    let backup: Backup | null = null;
    let hasMore = false;
    try {
      const raw = parse(bytes);
      backup = readBackup(raw);
      const plans = fullLibrary(getState()).meal_plans ?? [];
      hasMore = !!(raw.progressPics ?? raw.account?.progress_pics)?.length || !!backup?.library.meal_plans?.some((x) => !plans.some((y) => y.id === x.id));
    } catch {
      // Kein JSON oder beschädigt
    }
    if (!backup) return notice(t('notABackup'), t('notABackupBody'));
    const found = backup;
    const { scope } = getState();
    confirm(t('loadTitle'), t('loadBody', { workouts: found.library.workouts.length, templates: found.library.templates.length }), t('loadIt'), () => {
      if (getState().scope !== scope) return;
      const n = importBackup(found);
      haptic.success();
      syncSoon();
      notice(n > 0 ? t('loadDone', { n }) : t('loadNothing'), hasMore ? t('loadNoPhotos') : undefined);
    });
  });

  const spinner = <ActivityIndicator />;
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
