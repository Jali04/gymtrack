// Töne bei jedem Wechsel. Als lokale Mitteilungen, damit sie auch bei
// gesperrtem Handy kommen. Der Text bleibt neutral.
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import type { Cue } from '../core/intervals';
import { t } from './i18n';
import { askOnce, CHANNEL, enqueue, ensureChannel } from './rest-notification';

const PREFIX = 'interval-';

async function clear() {
  const planned = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(planned
    .filter((n) => n.identifier.startsWith(PREFIX))
    .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  // Bei gesperrtem Handy sammeln sie sich sonst in der Mitteilungszentrale.
  const shown = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(shown
    .filter((n) => n.request.identifier.startsWith(PREFIX))
    .map((n) => Notifications.dismissNotificationAsync(n.request.identifier)));
}

export const clearIntervals = () => enqueue(clear);

/** `startedAt`: gedachter Start, Unterbrechungen schon herausgerechnet. */
export function scheduleIntervals(startedAt: number, cues: Cue[], sound: boolean) {
  return enqueue(async () => {
    await clear();
    if (Platform.OS === 'android') await ensureChannel();
    if (!(await askOnce())) return;
    const title = { work: t('intervalGo'), rest: t('pause'), done: t('intervalDone') };
    await Promise.all(cues.map((cue) => {
      const date = startedAt + cue.at * 1000;
      if (date <= Date.now()) return undefined;
      return Notifications.scheduleNotificationAsync({
        identifier: `${PREFIX}${cue.at}`,
        content: {
          title: title[cue.phase],
          body: cue.phase === 'work' ? t('intervalRound', { n: cue.round }) : undefined,
          sound: sound ? 'default' : undefined,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
      });
    }));
  });
}
