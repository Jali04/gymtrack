import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, TextInput, View } from 'react-native';

import { readShared, sharedItems, sharedNames } from '../../core/share';
import { haptic } from '../../lib/haptics';
import { exerciseName, t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { addShared, fullLibrary, isReady, useApp } from '../../state/store';
import { FormPage } from '../../ui/FormPage';
import { Button, Group, Row, Text } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';

/** Vorlage oder Programm von jemand anderem, als Text geschickt. Erst ansehen, dann hinzufügen. */
export default function InsertShared() {
  const c = useColors();
  const library = useApp(fullLibrary);
  const ready = useApp(isReady);
  const [text, setText] = useState('');
  const [added, setAdded] = useState(false);
  const left = useRef(false);

  const [empty, setEmpty] = useState(false);

  const shared = useMemo(() => (text.trim() ? readShared(text) : null), [text]);
  const items = useMemo(() => {
    let k = 0;
    return shared && sharedItems(library, shared, () => `neu${++k}`);
  }, [library, shared]);
  const names = shared && items && sharedNames(library, shared, items);
  const known = !!items && !items.templates.length && !items.program;

  const back = () => {
    if (left.current) return;
    left.current = true;
    router.back();
  };
  const paste = async () => {
    const copied = await Clipboard.getStringAsync().catch(() => '');
    setText(copied);
    setEmpty(!copied.trim());
    const found = readShared(copied);
    AccessibilityInfo.announceForAccessibility(!copied.trim() ? t('clipboardEmpty') : found ? t('sharedFound', { name: found.program?.name ?? found.templates[0].name }) : t('sharedUnknown'));
  };
  const save = () => {
    if (left.current || !shared || !addShared(shared)) return;
    setAdded(true);
    haptic.success();
    AccessibilityInfo.announceForAccessibility(t('sharedAdded'));
    syncSoon();
    back();
  };

  return (
    <FormPage title={t('insertShared')} action={t('addShared')} disabled={!ready || !shared || (known && !added)} onCancel={back} onSave={save}>
      {!shared && (
        <View style={{ gap: space.m }}>
          <Text color="muted">{t('insertSharedHint')}</Text>
          <Button label={t('pasteIt')} icon="doc.text.fill" kind="secondary" onPress={() => void paste()} />
          <TextInput
            value={text}
            onChangeText={(next) => {
              setText(next);
              setEmpty(false);
            }}
            placeholder={t('sharedField')}
            accessibilityLabel={t('sharedField')}
            placeholderTextColor={c.muted}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            style={{ minHeight: 110, maxHeight: 180, backgroundColor: c.field, color: c.text, borderRadius: radius.field, padding: space.m, fontSize: 15, textAlignVertical: 'top' }}
          />
          {(empty || !!text.trim()) && <Text color="danger">{t(empty ? 'clipboardEmpty' : 'sharedUnknown')}</Text>}
        </View>
      )}
      {shared && items && (
        <>
          {shared.program && (
            <View style={{ gap: space.xs }}>
              <Text variant="title">{shared.program.name}</Text>
              <Text color="muted">{t('programWith')}</Text>
            </View>
          )}
          {known && !added && <Text color="muted">{t('sharedKnown')}</Text>}
          <Group>
            {shared.templates.map((x, i) => (
              <Row
                key={x.id}
                first={i === 0}
                icon="dumbbell.fill"
                title={x.name}
                detail={x.exerciseIds.map((id) => names!.get(id)!).map((x) => ({ ...x, name: exerciseName(x.name) })).map(({ name, isNew }) => (isNew && !added ? t('sharedNew', { name }) : name)).join(', ')}
              />
            ))}
          </Group>
          {!added && items.exercises.some((x) => !library.exercises.some((y) => y.id === x.exercise.id)) && <Text variant="small" color="muted">{t('sharedNewHint')}</Text>}
          {!added && <Button label={t('otherShared')} kind="plain" onPress={() => setText('')} />}
        </>
      )}
    </FormPage>
  );
}
