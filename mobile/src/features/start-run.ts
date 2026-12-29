import { router } from 'expo-router';
import { Linking } from 'react-native';

import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import type { RunTarget } from '../core/run';
import type { LocationAnswer } from '../lib/movement';
import { runActions } from '../state/run';
import { confirm, notice } from '../ui/dialogs';

/** Sagt, was fehlt. true = es geht los */
export function explain(answer: LocationAnswer | 'failed'): boolean {
  if (answer === 'denied' || answer === 'reduced') {
    const [title, body] = answer === 'denied' ? (['runNoLocation', 'runNoLocationBody'] as const) : (['runNotPrecise', 'runNotPreciseBody'] as const);
    confirm(t(title), t(body), t('cameraSettings'), () => void Linking.openSettings());
  } else if (answer !== 'granted') {
    notice(t('runFailed'));
  }
  return answer === 'granted';
}

let starting = false;

export async function startRun(into?: RunTarget) {
  if (starting) return;
  starting = true;
  try {
    if (explain(await runActions.start(into))) {
      haptic.success();
      router.push('/run');
    }
  } finally {
    starting = false;
  }
}
