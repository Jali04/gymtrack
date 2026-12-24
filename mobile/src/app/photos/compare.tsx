import { useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';

import type { Photo } from '../../core/photos';
import { PhotoArrows } from '../../features/PhotoArrows';
import { PhotoGate } from '../../features/PhotoGate';
import { photoDate, photoWeight } from '../../features/photo';
import { t } from '../../lib/i18n';
import { photoUri } from '../../lib/photo-files';
import { usePhotos } from '../../state/photos';
import { fullLibrary, useApp } from '../../state/store';
import { Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';

/** Zwei Fotos nebeneinander, jede Seite lässt sich für sich blättern. */
export default function ComparePhotos() {
  return <PhotoGate><Compare /></PhotoGate>;
}

function Compare() {
  const photos = usePhotos(useApp((s) => s.scope));
  const [left, setLeft] = useState(photos.length - 1);
  const [right, setRight] = useState(0);
  if (photos.length < 2) return null;
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ padding: space.l, gap: space.l }}>
      <View style={{ flexDirection: 'row', gap: space.s }}>
        <Side photos={photos} at={left} onGo={setLeft} name={t('photoLeft')} />
        <Side photos={photos} at={right} onGo={setRight} name={t('photoRight')} />
      </View>
      <Text variant="small" color="muted" style={{ textAlign: 'center' }}>{t('compareHint')}</Text>
    </ScrollView>
  );
}

function Side({ photos, at, onGo, name }: { photos: Photo[]; at: number; onGo: (at: number) => void; name: string }) {
  const photo = photos[at];
  const c = useColors();
  const scope = useApp((s) => s.scope);
  const weight = useApp((s) => photoWeight(fullLibrary(s), photo, s));
  return (
    <View style={{ flex: 1, gap: space.s }}>
      <Image accessible accessibilityLabel={`${name}. ${t('photoFrom', { date: photoDate(photo.date) })}`} source={{ uri: photoUri(scope, photo.id) }} style={[styles.image, { backgroundColor: c.field }]} />
      <View style={{ alignItems: 'center' }} accessibilityLiveRegion="polite">
        <Text variant="headline">{photoDate(photo.date)}</Text>
        <Text variant="small" color="muted">{weight || ' '}</Text>
      </View>
      <View style={{ alignItems: 'center' }}><PhotoArrows at={at} count={photos.length} onGo={onGo} name={name} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', aspectRatio: 9 / 16, borderRadius: radius.field, borderCurve: 'continuous' },
});
