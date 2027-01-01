import { Appearance } from 'react-native';

/**
 * Gilt für das ganze Fenster der App, also auch für Tastatur, Menüs und Meldungen von iOS.
 * `useColorScheme` liefert danach die Wahl statt der Einstellung des Handys.
 */
export const applyAppearance = (choice: 'auto' | 'light' | 'dark') => Appearance.setColorScheme(choice);
