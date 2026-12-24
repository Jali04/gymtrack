import { router, Stack } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, TextInput } from 'react-native';

import { mealPlanOf, planToEdit } from '../../core/nutrition';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { fullLibrary, getState, mealPlansReady, saveMealPlan, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { IconButton } from '../../ui/kit';
import { radius, space, useColors } from '../../ui/theme';
import { useKeyboardHeight } from '../../ui/useKeyboardHeight';

const MAX = 20_000;

/** Ein Textfeld über die ganze Seite. Leeren löscht nur den Text. */
export default function EditPlan() {
  const c = useColors();
  const ready = useApp(mealPlansReady);
  const [opened] = useState(() => planToEdit(fullLibrary(getState())));
  const before = opened?.content ?? '';
  // Ein längerer Plan aus der Web-App wird nicht gekürzt.
  const max = Math.max(MAX, before.length);
  const [text, setText] = useState(before);
  const left = useRef(false);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const cursor = useRef<{ start: number; end: number } | null>(null);
  const keyboard = useKeyboardHeight();

  const back = () => {
    if (left.current) return;
    left.current = true;
    // Ohne Plan gibt es dahinter nichts mehr zu lesen.
    if (before.trim() && !mealPlanOf(fullLibrary(getState()))) router.dismissTo('/nutrition');
    else router.back();
  };
  const discard = () => {
    left.current = true;
    router.back();
  };
  const cancel = () => {
    if (text !== before) confirm(t('discardChanges'), '', t('intervalDiscard'), discard, true, t('keepEditing'));
    else discard();
  };
  const save = () => {
    if (left.current) return;
    if (text === before || !(text.trim() || before.trim())) return back();
    const write = () => {
      haptic.success();
      saveMealPlan(opened, text.trim() && text);
      syncSoon();
      back();
    };
    if (text.trim()) write();
    else confirm(t('clearPlan'), t('clearPlanBody'), t('clearIt'), write, true);
  };

  return (
    <FormPage fixed title={opened?.name || t('mealPlan')} error={text.length >= max ? t('planFull') : null} action={t('save')} disabled={!ready} onCancel={cancel} onSave={save}>
      <Stack.Screen options={{ headerRight: keyboard ? () => <IconButton icon="keyboard.chevron.compact.down" label={t('hideKeyboard')} color="accentText" onPress={Keyboard.dismiss} /> : undefined }} />
      <TextInput
        ref={field}
        multiline
        onSelectionChange={(e) => (cursor.current = e.nativeEvent.selection)}
        // Die Tastatur macht das Feld kleiner. Erst das Setzen der Stelle holt den Cursor wieder ins Bild.
        onLayout={() => keyboard != null && cursor.current && field.current?.setSelection(cursor.current.start, cursor.current.end)}
        autoFocus={!before}
        value={text}
        onChangeText={setText}
        maxLength={max}
        accessibilityLabel={opened?.name || t('mealPlan')}
        placeholder={t('mealPlanExample')}
        placeholderTextColor={c.muted}
        maxFontSizeMultiplier={1.6}
        textAlignVertical="top"
        style={{ flex: 1, borderRadius: radius.card, borderCurve: 'continuous', padding: space.l, paddingTop: space.l, fontSize: 17, lineHeight: 25, backgroundColor: c.card, color: c.text }}
      />
    </FormPage>
  );
}
