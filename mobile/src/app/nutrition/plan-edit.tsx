import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { TextInput } from 'react-native';

import { planToEdit } from '../../core/nutrition';
import { haptic } from '../../lib/haptics';
import { t } from '../../lib/i18n';
import { syncSoon } from '../../state/account';
import { fullLibrary, getState, mealPlansReady, saveMealPlan, useApp } from '../../state/store';
import { confirm } from '../../ui/dialogs';
import { FormPage } from '../../ui/FormPage';
import { radius, space, useColors } from '../../ui/theme';

const MAX = 20_000;

/** Ein Textfeld über die ganze Seite. Leeren entfernt den Plan aus der Anzeige. */
export default function EditPlan() {
  const c = useColors();
  const ready = useApp(mealPlansReady);
  const [opened] = useState(() => planToEdit(fullLibrary(getState())));
  const before = opened?.content ?? '';
  const [text, setText] = useState(before);
  const left = useRef(false);

  const back = () => {
    if (left.current) return;
    left.current = true;
    // Ohne Text gibt es dahinter nichts mehr zu lesen.
    if (!text.trim() && before.trim()) router.dismissTo('/nutrition');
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
    if (text !== before) {
      haptic.success();
      saveMealPlan(opened, text);
      syncSoon();
    }
    back();
  };

  return (
    <FormPage fixed title={t('mealPlan')} action={t('save')} disabled={!ready} onCancel={cancel} onSave={save}>
      <TextInput
        multiline
        autoFocus={!before}
        value={text}
        onChangeText={setText}
        // Ein längerer Plan aus der Web-App wird nicht gekürzt.
        maxLength={Math.max(MAX, before.length)}
        accessibilityLabel={t('mealPlan')}
        placeholder={t('mealPlanExample')}
        placeholderTextColor={c.muted}
        maxFontSizeMultiplier={1.6}
        textAlignVertical="top"
        style={{ flex: 1, borderRadius: radius.card, borderCurve: 'continuous', padding: space.l, paddingTop: space.l, fontSize: 17, lineHeight: 25, backgroundColor: c.card, color: c.text }}
      />
    </FormPage>
  );
}
