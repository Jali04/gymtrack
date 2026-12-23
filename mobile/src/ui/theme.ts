import { useColorScheme } from 'react-native';

const dark = {
  bg: '#09090b', card: '#17171a', field: '#232328', text: '#fafafa', muted: '#a1a1aa', line: '#2a2a30',
  accent: '#c8f135', onAccent: '#0a0a0a', accentText: '#c8f135', accentSoft: '#232a10',
  warn: '#f5a623', danger: '#ff6961',
};
const light: typeof dark = {
  bg: '#f4f4f5', card: '#ffffff', field: '#ececee', text: '#09090b', muted: '#62626b', line: '#dcdce0',
  // Das helle Limettengrün ist als Schrift auf Weiß nicht lesbar, als Fläche schon.
  accent: '#c8f135', onAccent: '#0a0a0a', accentText: '#476f00', accentSoft: '#eaf7c3',
  warn: '#9a5b00', danger: '#c62218',
};

/** Muskelkarte, von wenig nach viel */
export const ramps = {
  dark: { low: '#4c5c22', solid: '#6f8f28', high: '#9cc72e', veryHigh: '#c8f135' },
  light: { low: '#b3cf6b', solid: '#8ab434', high: '#5f8a10', veryHigh: '#365400' },
};

export type Theme = typeof dark;
export const themes = { dark, light };
export const useIsLight = () => useColorScheme() === 'light';
export const useColors = (): Theme => (useIsLight() ? light : dark);

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };
export const radius = { field: 10, card: 18, button: 14 };
/** Mindestgröße für alles, was man antippt. */
export const TOUCH = 44;
