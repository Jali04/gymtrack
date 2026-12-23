import { router } from 'expo-router';

import type { Template } from '../core/types';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { deleteItem, draftActions } from '../state/store';
import { confirm, menu } from '../ui/dialogs';

export function editTemplate(id?: string) {
  draftActions.open(id);
  router.push('/template/edit');
}

/** `leave` schließt nach dem Löschen die Vorschau. */
export function templateMenu(template: Template, leave?: () => void) {
  const remove = () =>
    confirm(t('deleteTemplateTitle', { name: template.name }), t('deleteTemplateBody'), t('deleteIt'), () => {
      leave?.();
      deleteItem('templates', template.id);
      void syncNow();
    }, true);
  menu(template.name, [
    { label: t('edit'), onPress: () => editTemplate(template.id) },
    {
      label: t('duplicate'),
      onPress: () => {
        // Der Name muss fast immer noch angepasst werden, also gleich öffnen.
        draftActions.openCopy(template.id);
        router.push('/template/edit');
      },
    },
    // Zwei Dialoge nacheinander: iOS muss den ersten erst schließen.
    { label: t('deleteIt'), danger: true, onPress: () => setTimeout(remove, 350) },
  ]);
}
