import { router } from 'expo-router';
import { Linking } from 'react-native';

import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { runActions } from '../state/run';
import { confirm, notice } from '../ui/dialogs';

let starting = false;

export async function startRun() {
  if (starting) return;
  starting = true;
  try {
    const answer = await runActions.start();
    if (answer === 'granted') {
      haptic.success();
      router.push('/run');
    } else if (answer === 'denied' || answer === 'reduced') {
      const [title, body] = answer === 'denied' ? (['runNoLocation', 'runNoLocationBody'] as const) : (['runNotPrecise', 'runNotPreciseBody'] as const);
      confirm(t(title), t(body), t('cameraSettings'), () => void Linking.openSettings());
    } else {
      notice(t('runFailed'));
    }
  } finally {
    starting = false;
  }
}
