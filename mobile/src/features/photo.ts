import { Linking } from 'react-native';

import type { Photo } from '../core/photos';
import { weightAt } from '../core/photos';
import type { Library } from '../core/types';
import { discard, pickPhotos, type Picked } from '../lib/photo-files';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { addPhotos } from '../state/photos';
import { getState, langOf, unitOf, type AppState } from '../state/store';
import { confirm, menu, notice } from '../ui/dialogs';
import { bodyWeightText } from './progress';

export const photoDate = (time: number) => new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

export function photoWeight(library: Library, photo: Photo, s: AppState): string {
  const kg = weightAt(library, photo.date);
  return kg == null ? '' : bodyWeightText(kg, unitOf(s), langOf(s));
}

/** `onBusy` läuft, solange die Bilder verkleinert werden. */
export function askForPhotos(onBusy: (busy: boolean) => void) {
  const { scope } = getState();
  const store = async (picked: Picked[], from: 'camera' | 'library') => {
    onBusy(true);
    const failed = await addPhotos(picked, scope);
    onBusy(false);
    // Aus der Mediathek lässt sich neu wählen. Ein Kamerafoto gäbe es sonst nicht mehr.
    if (failed.length && from === 'library') {
      failed.forEach((x) => discard(x.uri));
      notice(t(failed.length === 1 ? 'photoFailed' : 'photosFailed', { n: failed.length }), t('photoFailedBody'));
    } else if (failed.length) confirm(t(failed.length === 1 ? 'photoFailed' : 'photosFailed', { n: failed.length }), t('photoFailedBody'), t('retry'), () => void store(failed, from));
    else haptic.success();
  };
  const add = (from: 'camera' | 'library') => async () => {
    const picked = await pickPhotos(from).catch(() => undefined);
    if (picked === null) return confirm(t('cameraNeeded'), t('cameraNeededBody'), t('cameraSettings'), () => void Linking.openSettings());
    if (!picked) return notice(t('photoFailed'));
    if (picked.length) await store(picked, from);
  };
  menu(t('addPhoto'), [
    { label: t('takePhoto'), onPress: () => void add('camera')() },
    { label: t('choosePhotos'), onPress: () => void add('library')() },
  ]);
}
