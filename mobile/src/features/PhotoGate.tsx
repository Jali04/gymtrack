import { useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { t } from '../lib/i18n';
import { unlockPhotos, useUnlocked } from '../state/photos';
import { Button, Empty } from '../ui/kit';
import { space, useColors } from '../ui/theme';

/** Zeigt Fotos erst nach Face ID. Im App-Umschalter liegt die gesperrte Seite darüber. */
export function PhotoGate({ children }: PropsWithChildren) {
  const c = useColors();
  const unlocked = useUnlocked();
  const [covered, setCovered] = useState(AppState.currentState === 'background');
  useEffect(() => {
    let left = false;
    void unlockPhotos();
    const listener = AppState.addEventListener('change', (now) => {
      setCovered(now !== 'active');
      // Zurück aus dem Hintergrund einmal von selbst fragen.
      if (now === 'background') left = true;
      if (now === 'active' && left) {
        left = false;
        void unlockPhotos();
      }
    });
    return () => listener.remove();
  }, []);
  // Der Dialog von Face ID macht die App „inactive“. Weil beide Male dieselbe Seite zu sehen ist, blitzt nach dem
  // Entsperren nichts auf: Sobald die App wieder aktiv ist, kommen die Fotos.
  const locked = (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, padding: space.l }]}>
      <Empty icon="lock.fill" title={t('photosLocked')} body={t('photosLockedBody')} />
      <Button label={t('photoUnlock')} onPress={() => void unlockPhotos()} />
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {unlocked && children}
      {(!unlocked || covered) && locked}
    </View>
  );
}
