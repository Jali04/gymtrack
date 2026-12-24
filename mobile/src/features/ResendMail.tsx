import { useState } from 'react';

import { t } from '../lib/i18n';
import { sendConfirmMail } from '../state/account';
import { notice } from '../ui/dialogs';
import { Button } from '../ui/kit';

/** Schickt den Link zum Bestätigen des Kontos noch einmal. */
export function ResendMail({ email }: { email: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button kind="plain" label={t('resendMail')} busy={busy} onPress={() => {
      setBusy(true);
      void sendConfirmMail(email).then((result) => {
        setBusy(false);
        notice(t(result.ok ? 'mailResent' : result.message));
      });
    }} />
  );
}
