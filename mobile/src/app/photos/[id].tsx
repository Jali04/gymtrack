import { router, useLocalSearchParams } from 'expo-router';
import { Image, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { measuredAt } from '../../core/body';
import { dayKey } from '../../core/ease';
import { PhotoArrows } from '../../features/PhotoArrows';
import { PhotoGate } from '../../features/PhotoGate';
import { photoDate, photoWeight } from '../../features/photo';
import { t } from '../../lib/i18n';
import { photoUri } from '../../lib/photo-files';
import { removePhoto, setPhotoDate, usePhotos } from '../../state/photos';
import { fullLibrary, useApp } from '../../state/store';
import { DateField } from '../../ui/DateField';
import { confirm } from '../../ui/dialogs';
import { IconButton, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';

export default function PhotoPage() {
  return <PhotoGate><Viewer /></PhotoGate>;
}

function Viewer() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const scope = useApp((s) => s.scope);
  const photos = usePhotos(scope);
  const at = photos.findIndex((p) => p.id === id);
  const photo = photos[at];
  const weight = useApp((s) => (photo ? photoWeight(fullLibrary(s), photo, s) : ''));
  if (!photo) return null;
  const uri = photoUri(scope, id);
  const remove = () => confirm(t('deletePhotoTitle'), t('deletePhotoBody'), t('deleteIt'), () => {
    router.back();
    removePhoto(id);
  }, true);
  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom }}>
      <Image accessible accessibilityLabel={t('photoFrom', { date: photoDate(photo.date) })} source={{ uri }} resizeMode="contain" style={{ flex: 1 }} />
      <View style={[styles.bar, { borderTopColor: c.line }]}>
        <View style={styles.line}>
          <DateField label={t('photoTaken')} value={dayKey(photo.date)} max={dayKey(Date.now())} onChange={(day) => setPhotoDate(id, measuredAt(day, Date.now(), photo.date))} />
          <Text color="muted">{weight}</Text>
        </View>
        <View style={styles.line}>
          <PhotoArrows at={at} count={photos.length} onGo={(i) => router.setParams({ id: photos[i].id })} />
          <View style={styles.buttons}>
            <IconButton icon="square.and.arrow.up.fill" label={t('sharePhoto')} color="text" onPress={() => void Share.share({ url: uri }).catch(() => {})} />
            <IconButton icon="trash.fill" label={t('deletePhoto')} color="danger" onPress={remove} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, padding: space.l, gap: space.s },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  buttons: { flexDirection: 'row', gap: space.s },
});
