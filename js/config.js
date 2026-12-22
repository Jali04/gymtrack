/* =============================================
   GYMTRACK / DSCPLN — Configuration
   ============================================= */

const SUPABASE_CONFIG = {
  // Replace these with your actual Supabase credentials:
  url: 'https://delftllxvzpkbdarqdpd.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRlbGZ0bGx4dnpwa2JkYXJxZHBkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAyNTQ4MDcsImV4cCI6MjA5NTgzMDgwN30.oxVl_W9AMn5Iu21tqUHpyNZMxFsKczSpDplHXXa2SAM'
};

// Umzug auf eine eigene Domain (Ablauf: docs/umzug-domain.md).
// Leer = Umzugshinweise aus. Zum Einschalten die neue Adresse eintragen,
// z. B. 'https://app.example.de/'. Alte und neue Adresse nutzen dieselbe Datei.
const APP_MOVE = {
  oldOrigins: ['https://jali04.github.io'],
  newUrl: ''
};
