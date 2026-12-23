import { ActionSheetIOS, Alert, Platform } from 'react-native';

import { t } from '../lib/i18n';

interface Choice {
  label: string;
  onPress: () => void;
  danger?: boolean;
}

/** Natives Auswahlmenü von unten. */
export function menu(title: string, choices: Choice[]) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...choices.map((c) => c.label), t('cancel')],
        cancelButtonIndex: choices.length,
        destructiveButtonIndex: choices.flatMap((c, i) => (c.danger ? [i] : [])),
      },
      (i) => choices[i]?.onPress(),
    );
    return;
  }
  if (Platform.OS === 'web') {
    const answer = window.prompt([title, ...choices.map((c, i) => `${i + 1} ${c.label}`)].join('\n'));
    choices[Number(answer) - 1]?.onPress();
    return;
  }
  Alert.alert(title, undefined, [
    ...choices.map((c) => ({ text: c.label, onPress: c.onPress, style: c.danger ? ('destructive' as const) : undefined })),
    { text: t('cancel'), style: 'cancel' as const },
  ]);
}

export function confirm(title: string, body: string, action: string, onConfirm: () => void, danger = false, keep = t('cancel')) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n${body}`)) onConfirm();
    return;
  }
  Alert.alert(title, body, [
    { text: keep, style: 'cancel' },
    { text: action, style: danger ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}

export function notice(title: string, body?: string) {
  if (Platform.OS === 'web') window.alert(`${title}\n${body ?? ''}`);
  else Alert.alert(title, body);
}
