import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, StyleSheet, Switch, useWindowDimensions, View } from 'react-native';

import { weightAt, type Photo } from '../../core/photos';
import { weightIn } from '../../core/format';
import { PhotoGate } from '../../features/PhotoGate';
import { askForPhotos, photoDate } from '../../features/photo';
import { bodyWeightNumber } from '../../features/progress';
import { hasDeviceLock } from '../../lib/device-lock';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { photoUri } from '../../lib/photo-files';
import { adoptGuestPhotos, guestPhotos, lockPhotos, setPhotoLock, usePhotos } from '../../state/photos';
import { fullLibrary, langOf, unitOf, useApp } from '../../state/store';
import { notice } from '../../ui/dialogs';
import { Button, Card, Empty, Group, Icon, IconButton, Row, Tap, Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';

export default function PhotosPage() {
  // Wer die Fotos verlässt, muss sie beim nächsten Mal wieder entsperren.
  useEffect(() => lockPhotos, []);
  return <PhotoGate><Photos /></PhotoGate>;
}

function Photos() {
  const c = useColors();
  const scope = useApp((s) => s.scope);
  const photos = usePhotos(scope);
  const locked = useApp((s) => s.prefs.photoLock !== false);
  const [busy, setBusy] = useState(false);
  const [canLock, setCanLock] = useState(true);
  useEffect(() => void hasDeviceLock().then(setCanLock), []);
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - 2 * space.l - 2 * space.m) / 3);
  const waiting = guestPhotos();
  const add = () => askForPhotos(setBusy);
  const adopt = async () => {
    if (busy) return;
    setBusy(true);
    const failed = await adoptGuestPhotos();
    setBusy(false);
    if (failed) notice(t(failed === 1 ? 'photoFailed' : 'photosFailed', { n: failed }));
    else haptic.success();
  };
  const header = (
    <View style={{ gap: space.xl, flexGrow: 1 }}>
      {!photos.length && <Empty icon="photo.on.rectangle" title={t('noPhotos')} body={t('noPhotosBody')} />}
      {photos.length > 1 && <FirstAndLast photos={photos} scope={scope} />}
      {!photos.length && <Button label={t('addPhoto')} icon="plus" busy={busy} onPress={add} />}
      {waiting > 0 && (
        <Group>
          <Row first icon="photo.on.rectangle" title={t(waiting === 1 ? 'adoptPhoto' : 'adoptPhotos', { n: waiting })} detail={t('adoptPhotosBody')} onPress={() => void adopt()} />
        </Group>
      )}
    </View>
  );
  const footer = (
    <View style={{ gap: space.s }}>
      <Group>
        <Row first icon="lock.fill" title={t('photoLock')} detail={canLock ? undefined : t('photoNoLock')} right={<Switch value={locked && canLock} disabled={!canLock} onValueChange={(on) => void setPhotoLock(on)} accessibilityLabel={t('photoLock')} trackColor={{ true: c.accentText }} />} />
      </Group>
      <Text variant="small" color="muted" style={{ marginHorizontal: space.l }}>{t('photosOnlyHere')}</Text>
    </View>
  );
  return (
    <>
      <Stack.Screen options={{ headerRight: photos.length ? () => (busy ? <ActivityIndicator accessibilityLabel={t('preparing')} /> : <IconButton icon="plus" label={t('addPhoto')} color="accentText" onPress={add} />) : undefined }} />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: space.l, gap: space.m, flexGrow: 1 }}
        data={photos}
        numColumns={3}
        columnWrapperStyle={{ gap: space.m }}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={{ marginBottom: space.m, flexGrow: photos.length ? 0 : 1 }}
        ListFooterComponent={footer}
        ListFooterComponentStyle={{ marginTop: space.m }}
        renderItem={({ item }) => (
          <Tap onPress={() => router.push({ pathname: '/photos/[id]', params: { id: item.id } })} accessibilityLabel={t('photoFrom', { date: photoDate(item.date) })} style={{ width: tile, gap: space.xs }}>
            <Image source={{ uri: photoUri(scope, item.id) }} style={[styles.image, { backgroundColor: c.field }]} />
            <Text variant="small" color="muted">{photoDate(item.date)}</Text>
          </Tap>
        )}
      />
    </>
  );
}

/** Erstes und neuestes Foto. Das ist der Vergleich, den man meistens sehen will. */
function FirstAndLast({ photos, scope }: { photos: Photo[]; scope: string }) {
  const c = useColors();
  const library = useApp(fullLibrary);
  const unit = useApp(unitOf);
  const lang = useApp(langOf);
  const [last, first] = [photos[0], photos[photos.length - 1]];
  const days = Math.round((last.date - first.date) / 86_400_000);
  const [from, to] = [first, last].map((p) => weightAt(library, p.date));
  const change = from == null || to == null ? 0 : Number(weightIn(to - from, unit).toFixed(1));
  const detail = [days ? t(days === 1 ? 'oneDay' : 'nDays', { n: days }) : t('sameDay'), change ? `${change > 0 ? '+' : '−'}${bodyWeightNumber(Math.abs(to! - from!), unit, lang)} ${unit}` : ''].filter(Boolean).join(' · ');
  return (
    <Tap onPress={() => router.push('/photos/compare')} accessibilityLabel={`${t('comparePhotos')}. ${photoDate(first.date)}, ${photoDate(last.date)}. ${detail}`}>
      <Card>
        <View style={styles.pair}>
          {[first, last].map((p) => (
            <View key={p.id} style={{ flex: 1, gap: space.xs }}>
              <Image source={{ uri: photoUri(scope, p.id) }} style={[styles.image, { backgroundColor: c.field }]} />
              <Text variant="small" color="muted">{photoDate(p.date)}</Text>
            </View>
          ))}
        </View>
        <View style={styles.line}>
          <View style={{ flex: 1 }}>
            <Text variant="headline">{t('comparePhotos')}</Text>
            <Text variant="small" color="muted">{detail}</Text>
          </View>
          <Icon name="chevron.right" size={14} color="muted" />
        </View>
      </Card>
    </Tap>
  );
}

const styles = StyleSheet.create({
  image: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.field, borderCurve: 'continuous' },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  pair: { flexDirection: 'row', gap: space.m },
});
