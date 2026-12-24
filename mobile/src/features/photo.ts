import { Linking } from 'react-native';

import type { Photo } from '../core/photos';
import { weightAt } from '../core/photos';
import type { Library } from '../core/types';
import { pickPhotos, type Picked } from '../lib/photo-files';
import { haptic } from '../lib/haptics';
import { locale, t } from '../lib/i18n';
import { addPhotos } from '../state/photos';
import { langOf, unitOf, type AppState } from '../state/store';
import { confirm, menu, notice } from '../ui/dialogs';
import { bodyWeightText } from './progress';

export const photoDate = (time: number) => new Date(time).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

export function photoWeight(library: Library, photo: Photo, s: AppState): string {
  const kg = weightAt(library, photo.date);
  return kg == null ? '' : bodyWeightText(kg, unitOf(s), langOf(s));
}

/** `onBusy` läuft, solange die Bilder verkleinert werden. */
export function askForPhotos(onBusy: (busy: boolean) => void) {
  const store = async (picked: Picked[]) => {
    onBusy(true);
    const failed = await addPhotos(picked);
    onBusy(false);
    if (failed.length) confirm(t(failed.length === 1 ? 'photoFailed' : 'photosFailed', { n: failed.length }), t('photoFailedBody'), t('retry'), () => void store(failed));
    else haptic.success();
  };
  const add = (from: 'camera' | 'library') => async () => {
    const picked = await pickPhotos(from).catch(() => undefined);
    if (picked === null) return confirm(t('cameraNeeded'), t('cameraNeededBody'), t('cameraSettings'), () => void Linking.openSettings());
    if (!picked) return notice(t('photoFailed'));
    if (picked.length) await store(picked);
  };
  menu(t('addPhoto'), [
    { label: t('takePhoto'), onPress: () => void add('camera')() },
    { label: t('choosePhotos'), onPress: () => void add('library')() },
  ]);
}
