import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { measuredAt } from '../../core/body';
import { dayKey } from '../../core/ease';
import type { Photo } from '../../core/photos';
import { PhotoArrows, photoCount } from '../../features/PhotoArrows';
import { PhotoGate } from '../../features/PhotoGate';
import { photoDate, photoWeight } from '../../features/photo';
import { t } from '../../lib/i18n';
import { photoUri } from '../../lib/photo-files';
import { removePhoto, setPhotoDate, usePhotos } from '../../state/photos';
import { fullLibrary, useApp } from '../../state/store';
import { DateField } from '../../ui/DateField';
import { confirm, notice } from '../../ui/dialogs';
import { IconButton, Text } from '../../ui/kit';
import { space, useColors } from '../../ui/theme';

export default function PhotoPage() {
  // Hier oben, damit nach dem Entsperren dasselbe Foto wieder da ist.
  const [id, setId] = useState(useLocalSearchParams<{ id: string }>().id);
  return <PhotoGate><Viewer id={id} setId={setId} /></PhotoGate>;
}

function Viewer({ id, setId }: { id: string; setId: (id: string) => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [height, setHeight] = useState(0);
  const scope = useApp((s) => s.scope);
  const photos = usePhotos(scope);
  const at = photos.findIndex((p) => p.id === id);
  const photo = photos[at];
  const weight = useApp((s) => (photo ? photoWeight(fullLibrary(s), photo, s) : ''));
  // Von links nach rechts wird es neuer, wie in der Mediathek.
  const pages = [...photos].reverse();
  const page = photos.length - 1 - at;
  const list = useRef<FlatList<Photo>>(null);
  // Auch ein Pfeil lässt die Liste gleiten. Nur Wischen darf das Foto wechseln.
  const swiped = useRef(false);
  useEffect(() => {
    // Nach Pfeil, neuem Datum oder Löschen. Nach dem Wischen steht die Liste schon richtig.
    if (page >= 0 && page < photos.length) list.current?.scrollToOffset({ offset: page * width, animated: true });
  }, [page, photos.length, width]);
  if (!photo) return null;
  const remove = () => confirm(t('deletePhotoTitle'), t('deletePhotoBody'), t('deleteIt'), () => {
    const next = photos[at + 1] ?? photos[at - 1];
    try {
      removePhoto(id);
    } catch {
      return notice(t('photoNotDeleted'));
    }
    if (next) setId(next.id);
    else router.back();
  }, true);
  // „Bild sichern“ fehlt mit Absicht: Die Fotos sollen nicht nebenbei in der Mediathek und in iCloud landen.
  const share = () => void Share.share({ url: photoUri(scope, id) }, { excludedActivityTypes: ['com.apple.UIKit.activity.SaveToCameraRoll'] }).catch(() => {});
  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom }}>
      <Stack.Screen options={{ title: photoCount(at, photos.length) }} />
      <FlatList
        ref={list}
        style={{ flex: 1 }}
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        extraData={height}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        data={pages}
        keyExtractor={(p) => p.id}
        initialScrollIndex={page}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        windowSize={3}
        onScrollBeginDrag={() => {
          swiped.current = true;
        }}
        onMomentumScrollEnd={(e) => {
          if (!swiped.current) return;
          swiped.current = false;
          const shown = pages[Math.round(e.nativeEvent.contentOffset.x / width)];
          if (shown) setId(shown.id);
        }}
        renderItem={({ item }) => (
          <ScrollView
            style={{ width, height }}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
          >
            <Image accessible accessibilityLabel={t('photoFrom', { date: photoDate(item.date) })} source={{ uri: photoUri(scope, item.id) }} resizeMode="contain" style={{ width, height }} />
          </ScrollView>
        )}
      />
      <View style={[styles.bar, { borderTopColor: c.line }]}>
        <View style={styles.line}>
          <DateField label={t('photoTaken')} value={dayKey(photo.date)} max={dayKey(Date.now())} onChange={(day) => setPhotoDate(id, measuredAt(day, Date.now(), photo.date))} />
          <Text color="muted">{weight}</Text>
        </View>
        <View style={styles.line}>
          <PhotoArrows photos={photos} at={at} onGo={(i) => {
            swiped.current = false;
            setId(photos[i].id);
          }} />
          <View style={styles.buttons}>
            <IconButton icon="square.and.arrow.up.fill" label={t('sharePhoto')} color="text" onPress={share} />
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
