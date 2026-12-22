// Einwilligung nach Art. 9 DSGVO, gleiche Version und gleicher Wortlaut wie
// js/auth.js. Ohne sie wird nichts aus der Cloud gelesen oder hineingeschrieben.
// tests/web-parity.test.ts prüft, dass beide Apps denselben Text zeigen.

export const HEALTH_CONSENT_VERSION = '2026-12-09';

export const HEALTH_CONSENT_TEXT = {
  de: 'Ich willige ausdrücklich ein, dass DSCPLN meine Gesundheitsdaten (Trainings, Körpergewicht und Maße, Ernährung, Supplements, Krankheits- und Abwesenheitszeiten) bei Supabase auf Servern in der EU (Irland) speichert, um sie zwischen meinen Geräten zu synchronisieren. Ich kann die Einwilligung jederzeit per E-Mail oder durch Löschen meines Kontos widerrufen.',
  en: 'I explicitly consent to DSCPLN storing my health data (workouts, body weight and measurements, nutrition, supplements, illness and absence periods) with Supabase on servers in the EU (Ireland) to sync it between my devices. I can withdraw this consent at any time by email or by deleting my account.',
} as const;

export function hasHealthConsent(user: { user_metadata?: Record<string, unknown> } | null | undefined): boolean {
  const m = user?.user_metadata;
  // Eine neuere Einwilligung (aus der Web-App) gilt auch hier und wird nie
  // durch diese ältere ersetzt. Die Versionen sind Datumsangaben.
  const version = m?.consent_health_version;
  return typeof version === 'string' && version >= HEALTH_CONSENT_VERSION && m?.age_confirmed_18 === true;
}

export function healthConsentMetadata(now = new Date()) {
  return {
    consent_health_version: HEALTH_CONSENT_VERSION,
    consent_health_at: now.toISOString(),
    age_confirmed_18: true,
  };
}
