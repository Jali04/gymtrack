// Fehler der Anmeldung in kurze Texte übersetzen, ohne Interna zu zeigen.
import type { TextKey } from '../lib/i18n';

const BY_CODE: Record<string, TextKey> = {
  invalid_credentials: 'signInFailed',
  email_not_confirmed: 'signInUnconfirmed',
  email_address_invalid: 'emailInvalid',
  validation_failed: 'emailInvalid',
  user_already_exists: 'emailTaken',
  email_exists: 'emailTaken',
  weak_password: 'passwordWeak',
  same_password: 'passwordSame',
  session_not_found: 'sessionExpired',
  session_expired: 'sessionExpired',
  reauthentication_needed: 'sessionExpired',
};

export function authProblem(error: unknown): TextKey {
  const { code = '', status, name } = (error ?? {}) as { code?: string; status?: number; name?: string };
  if (status === 429) return 'tooMany';
  if (BY_CODE[code]) return BY_CODE[code];
  if (name === 'AuthSessionMissingError' || status === 401) return 'sessionExpired';
  return name === 'AuthRetryableFetchError' && !status ? 'signInOffline' : 'authFailed';
}

/** Der Server verlangt 6 Zeichen. Für neue Passwörter darf es etwas mehr sein. */
export const PASSWORD_MIN = 8;
export function passwordProblem(next: string, repeated: string): TextKey | null {
  if (next.length < PASSWORD_MIN) return 'passwordShort';
  return next === repeated ? null : 'passwordsDiffer';
}
