import { router } from 'expo-router';

import type { Template } from '../core/types';
import { Share } from 'react-native';

import { templateCode } from '../core/share';
import { t } from '../lib/i18n';
import { syncNow } from '../state/account';
import { deleteItem, draftActions, fullLibrary, getState } from '../state/store';
import { confirm, menu } from '../ui/dialogs';

/** Der Code steht für sich am Ende: Die Web-App nimmt nur ihn allein. Vor dem Teilen-Menü muss iOS erst das andere Menü schließen. */
export const shareCode = (name: string, code: string) =>
  setTimeout(() => void Share.share({ message: `${t('shareText', { name })}\n\n${code}` }).catch(() => {}), 350);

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
    ...(template.exerciseIds.length ? [{ label: t('shareIt'), onPress: () => shareCode(template.name, templateCode(fullLibrary(getState()), template)) }] : []),
    // Zwei Dialoge nacheinander: iOS muss den ersten erst schließen.
    { label: t('deleteIt'), danger: true, onPress: () => setTimeout(remove, 350) },
  ]);
}
