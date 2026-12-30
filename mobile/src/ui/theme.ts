import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';

const dark = {
  bg: '#09090b', card: '#17171a', field: '#232328', text: '#fafafa', muted: '#a1a1aa', line: '#2a2a30',
  accent: '#c8f135', onAccent: '#0a0a0a', accentText: '#c8f135', accentSoft: '#232a10',
  warn: '#f5a623', danger: '#ff6961',
  // Farben mit fester Bedeutung: Krank, Urlaub, Deload, Rekorde und Nährwerte
  red: '#e5615f', blue: '#6ea8ff', purple: '#b18cff', teal: '#4fd1c5', gold: '#ffd24a',
  /** Zeile mit einem neuen Rekord */
  goldSoft: '#2f270b',
  // Muskelfigur: Körper in Ruhe und drei Stufen Glut. Rot heißt immer: Dein Körper hat gearbeitet.
  rested: '#77777f', glowLow: '#8f3a26', glowSolid: '#d8431f', glowHigh: '#ff6a2c',
};
const light: typeof dark = {
  bg: '#f4f4f5', card: '#ffffff', field: '#ececee', text: '#09090b', muted: '#62626b', line: '#dcdce0',
  // Das helle Limettengrün ist als Schrift auf Weiß nicht lesbar, als Fläche schon.
  accent: '#c8f135', onAccent: '#0a0a0a', accentText: '#476f00', accentSoft: '#eaf7c3',
  warn: '#9a5b00', danger: '#c62218',
  red: '#c23b3b', blue: '#2563d9', purple: '#7a4fd6', teal: '#0f766e', gold: '#8f6200',
  goldSoft: '#fff0bd',
  rested: '#c4c4cc', glowLow: '#dc917d', glowSolid: '#dd5a38', glowHigh: '#cc2a0c',
};

/** Fläche hinter einem neuen Rekord, hell und dunkel gleich, mit `onAccent` als Schrift */
export const RECORD = '#ffd24a';

/** Muskelkarte, von keinem Satz bis sehr viel. Die Figur ist hell und dunkel dieselbe. */
export const muscleRamp = { none: '#ffffff', low: '#ffcfc2', solid: '#ff9b84', high: '#f4513a', veryHigh: '#b3170b' };

export type Theme = typeof dark;
export const themes = { dark, light };
export const useIsLight = () => useColorScheme() === 'light';
/** Die Karten nach dem Training sind immer dunkel, damit die Muskeln glühen. */
export const Stage = createContext(false);
export const useColors = (): Theme => {
  const isLight = useIsLight();
  return useContext(Stage) || !isLight ? dark : light;
};

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 };
export const radius = { field: 10, card: 18, button: 14 };
/** Mindestgröße für alles, was man antippt. */
export const TOUCH = 44;
