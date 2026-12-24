import Constants from 'expo-constants';

interface Environment {
  variant: 'development' | 'production';
  supabase: { url: string; anonKey: string } | null;
  webUrl: string | null;
}

// Festgelegt beim Bauen in config/environments.js. Dort wird auch verhindert,
// dass eine Entwicklungs-App die Produktiv-Datenbank bekommt.
const raw = Constants.expoConfig!.extra!.environment as Environment;
export const env: Environment = {
  variant: raw.variant,
  // Expo macht beim Einbetten aus null ein leeres Objekt.
  supabase: raw.supabase?.url ? raw.supabase : null,
  webUrl: typeof raw.webUrl === 'string' ? raw.webUrl : null,
};
export const isDev = env.variant !== 'production';

// Die Rechtsseiten sind für alle Varianten dieselben öffentlichen Seiten.
const LEGAL = 'https://jali04.github.io/gymtrack/legal/';
export const legalUrls = (lang: 'de' | 'en') => {
  const anchor = lang === 'en' ? '#en' : '';
  return { claude: `${LEGAL}datenschutz.html#claude${lang === 'en' ? '-en' : ''}`, privacy: `${LEGAL}datenschutz.html${anchor}`, imprint: `${LEGAL}impressum.html${anchor}` };
};
