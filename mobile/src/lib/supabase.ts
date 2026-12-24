import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

import { env } from './env';
import { sessionStorage } from './session-storage';

/** null = Entwicklungs-App ohne Dev-Datenbank: alles bleibt auf dem Gerät. */
export const supabase = env.supabase
  ? createClient(env.supabase.url, env.supabase.anonKey, {
      auth: { storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;

// Im Hintergrund stehen Timer still; das Token wird beim Zurückkommen erneuert.
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase?.auth.startAutoRefresh();
  else supabase?.auth.stopAutoRefresh();
});

/** Dorthin führen Links aus E-Mails. Die Testdatenbank hat keine Webseite. */
export const mailTarget = env.webUrl ?? undefined;
