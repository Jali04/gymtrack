import { useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { t } from '../lib/i18n';
import { unlockPhotos, useUnlocked } from '../state/photos';
import { Button, Empty, Icon } from '../ui/kit';
import { space, useColors } from '../ui/theme';

/** Zeigt Fotos erst nach Face ID. Im App-Umschalter liegt eine leere Fläche darüber. */
export function PhotoGate({ children }: PropsWithChildren) {
  const c = useColors();
  const unlocked = useUnlocked();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    let left = false;
    void unlockPhotos();
    const listener = AppState.addEventListener('change', (now) => {
      setActive(now === 'active');
      // Zurück aus dem Hintergrund einmal von selbst fragen. Der Dialog von Face ID macht die App nur „inactive“.
      if (now === 'background') left = true;
      if (now === 'active' && left) {
        left = false;
        void unlockPhotos();
      }
    });
    return () => listener.remove();
  }, []);
  if (!unlocked) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: space.l }}>
        <Empty icon="lock.fill" title={t('photosLocked')} body={t('photosLockedBody')} />
        <Button label={t('photoUnlock')} onPress={() => void unlockPhotos()} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {children}
      {!active && <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: c.bg }]}><Icon name="lock.fill" size={34} color="muted" /></View>}
    </View>
  );
}

const styles = StyleSheet.create({ cover: { alignItems: 'center', justifyContent: 'center' } });
