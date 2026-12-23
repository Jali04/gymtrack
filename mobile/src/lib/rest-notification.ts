// Mitteilung am Ende der Pause, auch bei gesperrtem Handy. iOS stellt sie
// selbst zu, die App muss dafür nicht laufen. Auf dem Sperrbildschirm steht
// absichtlich nichts über Übung oder Gewicht.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { t } from './i18n';

const ID = 'rest-timer';
export const CHANNEL = 'rest';

Notifications.setNotificationHandler({
  // In der offenen App zeigt der Timer selbst das Ende; hier zählt nur der Ton.
  handleNotification: async (n) => ({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: n.request.content.sound != null,
    shouldSetBadge: false,
  }),
});

// Aufrufe nacheinander, damit ein schnelles "Start, Überspringen" nicht überholt wird.
let queue: Promise<unknown> = Promise.resolve();
export function enqueue(job: () => Promise<unknown>) {
  queue = queue.then(job).catch(() => {});
  return queue;
}

export async function notificationsAllowed(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

/** Fragt nur beim ersten Mal; danach merkt sich iOS die Antwort. */
export async function askOnce(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted || !current.canAskAgain) return current.granted;
  return (await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } })).granted;
}

export const ensureChannel = () =>
  Notifications.setNotificationChannelAsync(CHANNEL, { name: t('restTimer'), importance: Notifications.AndroidImportance.HIGH });

export function scheduleRestEnd(endAt: number, sound: boolean) {
  return enqueue(async () => {
    await Notifications.cancelScheduledNotificationAsync(ID);
    if (Platform.OS === 'android') {
      await ensureChannel();
    }
    if (!(await askOnce())) return;
    // Erst jetzt rechnen: Die Frage nach der Erlaubnis kann gedauert haben.
    const seconds = Math.round((endAt - Date.now()) / 1000);
    if (seconds < 1) return;
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { title: t('restOver'), body: t('restOverBody'), sound: sound ? 'default' : undefined },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, channelId: CHANNEL },
    });
  });
}

/** Nimmt die geplante und eine schon zugestellte Mitteilung zurück. */
export function clearRestEnd() {
  return enqueue(async () => {
    await Notifications.cancelScheduledNotificationAsync(ID);
    await Notifications.dismissNotificationAsync(ID);
  });
}
