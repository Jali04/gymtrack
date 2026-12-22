// Welche Datenbank eine App-Variante benutzen darf.
//
// Grundregel: Nur APP_VARIANT=production spricht mit der echten Datenbank.
// Alles andere ist die Entwicklungs-App und bekommt die echte Datenbank nie,
// auch nicht über Umgebungsvariablen: beide Adressen stehen fest hier.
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

function resolveEnvironment(env) {
  const variant = env.APP_VARIANT || 'development';

  if (variant === 'production') {
    return { variant, supabase: PROD_SUPABASE, webUrl: PROD_WEB_URL };
  }
  if (variant !== 'development') {
    throw new Error(`Unbekannte APP_VARIANT "${variant}" (erlaubt: development, production).`);
  }

  return { variant, supabase: DEV_SUPABASE, webUrl: null };
}

module.exports = { resolveEnvironment, PROD_SUPABASE_REF, PROD_SUPABASE, DEV_SUPABASE };
