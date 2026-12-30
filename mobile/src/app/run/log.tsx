import { router, Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { dayKey } from '../../core/ease';
import { clock, paceText, parseNum } from '../../core/format';
import { MAX_SPEED } from '../../core/run';
import { runSpan } from '../../core/run-stats';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncNow } from '../../state/account';
import { logRun } from '../../state/run';
import { isReady, useApp } from '../../state/store';
import { DateField } from '../../ui/DateField';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { Group, Row, Text } from '../../ui/kit';
import { NumberRow } from '../../ui/NumberRow';

const MAX_KM = 300;
const MAX_MINUTES = 24 * 60;
const EMPTY = { km: '', minutes: '', seconds: '' };

/** Lauf ohne GPS, zum Beispiel vom Laufband. Er wird ein normales Training wie ein aufgezeichneter. */
export default function LogRun() {
  const ready = useApp(isReady);
  const [form, setForm] = useState(EMPTY);
  const [today] = useState(() => dayKey(Date.now()));
  const [day, setDay] = useState(today);
  const [tried, setTried] = useState(false);
  const left = useRef(false);

  const km = form.km.trim() ? parseNum(form.km) : 0;
  const minutes = form.minutes.trim() ? parseNum(form.minutes) : 0;
  const seconds = form.seconds.trim() ? parseNum(form.seconds) : 0;
  const total = minutes == null || seconds == null || seconds > 59 ? 0 : minutes * 60 + seconds;
  const kmOk = km === 0 || (km != null && km >= 0.1 && km <= MAX_KM);
  const timeOk = total > 0 && total <= MAX_MINUTES * 60;
  const error = !timeOk ? t('runLogTime') : !kmOk ? t('runLogKm', { n: MAX_KM }) : (km ?? 0) * 1000 > total * MAX_SPEED ? t('runLogFast') : null;
  const pace = !error ? paceText(km, clock(total)) : '';

  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  const cancel = () => {
    if (form !== EMPTY || day !== today) confirm(t('discardChanges'), '', t('intervalDiscard'), back, true, t('keepEditing'));
    else back();
  };
  const save = () => {
    if (left.current) return;
    if (error) {
      haptic.warning();
      setTried(true);
      return AccessibilityInfo.announceForAccessibility(error);
    }
    logRun({ ...runSpan(day, total, Date.now()), seconds: total, meters: (km ?? 0) * 1000 });
    haptic.success();
    // Erst wenn die Seite zu ist, sonst geht die Ansage im Wechsel unter.
    setTimeout(() => AccessibilityInfo.announceForAccessibility(t('runPlaced')), 800);
    void syncNow();
    back();
  };
  return (
    <>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <FormPage title={t('runLog')} action={t('save')} disabled={!ready || !(form.km + form.minutes + form.seconds).trim()} error={tried ? error : null} onCancel={cancel} onSave={save}>
        <Group>
          <NumberRow first autoFocus title={t('runDistance')} unit="km" spokenUnit={t('kilometres')} value={form.km} onChange={(text) => setForm({ ...form, km: text })} />
          <NumberRow whole fieldWidth={56} title={t('minutes')} unit={t('minutesShort')} spoken={t('time')} spokenUnit={t('minutes')} value={form.minutes} maxLength={4} onChange={(text) => setForm({ ...form, minutes: text })} />
          <NumberRow whole fieldWidth={56} title={t('seconds')} unit={t('secondsShort')} spoken={t('time')} spokenUnit={t('seconds')} value={form.seconds} maxLength={2} onChange={(text) => setForm({ ...form, seconds: text })} />
          <Row title={t('measureDate')} right={<DateField label={t('measureDate')} value={day} max={today} onChange={setDay} />} />
        </Group>
        <Text color="muted">{pace ? `${t('runPaceAverage')}: ${pace}` : t('runLogBody')}</Text>
      </FormPage>
    </>
  );
}
