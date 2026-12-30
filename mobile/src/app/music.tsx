import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';

import { musicLink } from '../core/music';
import { openLink } from '../features/music';
import { haptic } from '../lib/haptics';
import { t } from '../lib/i18n';
import { storage } from '../state/storage';
import { useApp } from '../state/store';
import { FormPage } from '../ui/FormPage';
import { Button, Text } from '../ui/kit';
import { space } from '../ui/theme';
import { TextField } from '../ui/TextField';

/** Link zur eigenen Playlist. Mit `open` geht es nach dem Speichern gleich dorthin. */
export default function MusicPage() {
  const { open } = useLocalSearchParams<{ open?: string }>();
  const scope = useApp((s) => s.scope);
  const [saved] = useState(() => storage.music(scope));
  const [text, setText] = useState(saved);
  const [wrong, setWrong] = useState(false);
  // Ein zweiter Tipp während des Schließens darf nicht noch eine Seite zurückgehen.
  const left = useRef(false);
  const back = () => {
    left.current = true;
    router.back();
  };
  const save = () => {
    if (left.current) return;
    const link = musicLink(text);
    if (!link) {
      haptic.warning();
      setWrong(true);
      return AccessibilityInfo.announceForAccessibility(t('musicInvalid'));
    }
    storage.saveMusic(scope, link);
    haptic.success();
    back();
    if (open) openLink(link);
  };
  const remove = () => {
    if (left.current) return;
    storage.saveMusic(scope, '');
    haptic.warning();
    back();
  };
  return (
    <FormPage title={t('music')} action={t(open ? 'musicSaveOpen' : 'save')} disabled={!text.trim()} error={wrong ? t('musicInvalid') : null} onCancel={() => { if (!left.current) back(); }} onSave={save}>
      <Text color="muted">{t('musicBody')}</Text>
      <View style={{ gap: space.m }}>
        <TextField
          label={t('musicLink')}
          value={text}
          onChangeText={(next) => {
            setText(next);
            setWrong(false);
          }}
          autoFocus={!saved}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          clearButtonMode="while-editing"
          maxLength={300}
          returnKeyType="done"
        />
        <Text variant="small" color="muted">{t('musicPrivacy')}</Text>
      </View>
      {!!saved && <Button label={t('musicRemove')} kind="danger" onPress={remove} />}
    </FormPage>
  );
}
