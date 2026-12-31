import { router } from 'expo-router';
import { Linking } from 'react-native';

import { musicLink } from '../core/music';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { storage } from '../state/storage';
import { getState } from '../state/store';
import { notice } from '../ui/dialogs';
import { inputRegistry } from './input-registry';

export const openLink = (link: string) => void Linking.openURL(link).catch(() => notice(t('musicFailed')));

/** Öffnet die eigene Playlist. Beim ersten Mal fragt die App nach dem Link. */
export function openMusic() {
  // Ein offenes Feld wird sonst erst nach der Rückkehr übernommen.
  inputRegistry.close();
  haptic.tap();
  const link = musicLink(storage.music(getState().scope));
  if (link) openLink(link);
  else router.push({ pathname: '/music', params: { open: '1' } });
}
