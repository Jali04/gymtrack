// Welche Datenbank eine App-Variante benutzen darf.
//
// Grundregel: Nur APP_VARIANT=production spricht mit der echten Datenbank.
// Alles andere ist die Entwicklungs-App und bekommt die echte Datenbank nie,
// auch nicht über falsch gesetzte Umgebungsvariablen.
//
// Hier stehen nur öffentliche Werte (Projekt-URL und Anon-Key, wie in
// js/config.js der Web-App). Service-Role-Key, DB-Passwort und Signing-Keys
// gehören nie ins Repo.

const PROD_SUPABASE_REF = 'delftllxvzpkbdarqdpd';

const PROD_SUPABASE = {
  url: `https://${PROD_SUPABASE_REF}.supabase.co`,
  anonKey:
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRlbGZ0bGx4dnpwa2JkYXJxZHBkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAyNTQ4MDcsImV4cCI6MjA5NTgzMDgwN30.oxVl_W9AMn5Iu21tqUHpyNZMxFsKczSpDplHXXa2SAM',
};

// Test-Datenbank "DSCPLN Dev" mit reinen Testdaten. Neue Datenbankänderungen kommen zuerst hierhin.
const DEV_SUPABASE = {
  url: 'https://dbvmnxbwzvuqbptfjaeu.supabase.co',
  anonKey: 'sb_publishable_ru0YTYEmbaEqUXnp5HqT7Q_MFKORGlW',
};

const PROD_WEB_URL = 'https://jali04.github.io/gymtrack/';

/** Projekt-Ref und Rolle aus einem Supabase-JWT-Key; {} bei neuen sb_…-Keys. */
function readKeyClaims(key) {
  const part = String(key || '').split('.')[1];
  if (!part) return {};
  try {
    return JSON.parse(Buffer.from(part, 'base64').toString('utf8'));
  } catch {
    return {};
  }
}

function resolveEnvironment(env) {
  const variant = env.APP_VARIANT || 'development';

  if (variant === 'production') {
    return { variant, supabase: PROD_SUPABASE, webUrl: PROD_WEB_URL };
  }
  if (variant !== 'development') {
    throw new Error(`Unbekannte APP_VARIANT "${variant}" (erlaubt: development, production).`);
  }

  const url = (env.DSCPLN_DEV_SUPABASE_URL || '').trim();
  const anonKey = (env.DSCPLN_DEV_SUPABASE_ANON_KEY || '').trim();
  if (!url && !anonKey) return { variant, supabase: DEV_SUPABASE, webUrl: null };
  if (!url || !anonKey) {
    throw new Error('DSCPLN_DEV_SUPABASE_URL und DSCPLN_DEV_SUPABASE_ANON_KEY müssen beide gesetzt sein.');
  }
  const claims = readKeyClaims(anonKey);
  let address;
  try {
    address = new URL(url); // schreibt den Rechnernamen klein
  } catch {
    throw new Error('DSCPLN_DEV_SUPABASE_URL ist keine gültige Adresse.');
  }
  if (address.protocol !== 'https:') throw new Error('DSCPLN_DEV_SUPABASE_URL muss mit https:// beginnen.');
  if (address.hostname.includes(PROD_SUPABASE_REF) || claims.ref === PROD_SUPABASE_REF) {
    throw new Error('Die Entwicklungs-App darf nicht mit der Produktiv-Datenbank verbunden werden.');
  }
  if (claims.role === 'service_role' || anonKey.startsWith('sb_secret_')) {
    throw new Error('Das ist ein geheimer Schlüssel. In die App gehört nur der Anon-/Publishable-Key.');
  }
  return { variant, supabase: { url, anonKey }, webUrl: null };
}

module.exports = { resolveEnvironment, PROD_SUPABASE_REF, PROD_SUPABASE, DEV_SUPABASE };
