import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { applyAppearance } from '../lib/appearance';
import { t } from '../lib/i18n';
import { clearIntervals } from '../lib/interval-notifications';
import { clearExports } from '../lib/files';
import { startAccount } from '../state/account';
import { tidyPhotos } from '../state/photos';
import { startRuns } from '../state/run';
import { appearanceOf, getState, langOf, useApp } from '../state/store';
import { CancelButton, CloseButton } from '../ui/CancelButton';
import { useColors } from '../ui/theme';

void SplashScreen.preventAutoHideAsync();
// Vor dem ersten Bild, sonst blitzt kurz das Design des Handys auf.
applyAppearance(appearanceOf(getState()));

export default function RootLayout() {
  const c = useColors();
  const lang = useApp(langOf);
  const appearance = useApp(appearanceOf);
  const base = useColorScheme() === 'light' ? DefaultTheme : DarkTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: c.accentText, background: c.bg, card: c.bg, text: c.text, border: c.line },
  };

  useEffect(() => {
    clearExports();
    tidyPhotos();
    startAccount();
    startRuns();
    // Wurde die App mitten in Intervallen beendet, sollen deren Töne nicht weiterlaufen.
    void clearIntervals();
    void SplashScreen.hideAsync();
  }, []);
  // Auch beim Einhängen: Legt iOS ein neues Fenster an, kennt es die Wahl noch nicht.
  useEffect(() => applyAppearance(appearance), [appearance]);
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(c.bg);
  }, [c.bg]);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={theme}>
        <StatusBar style="auto" />
        {/* key: Nach einem Sprachwechsel werden alle Texte neu gesetzt. */}
        <Screens key={lang} />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

/** Eigene Komponente, weil der React-Compiler die Titel sonst nur einmal berechnet. */
function Screens() {
  const c = useColors();
  // Ab iOS 26 ist die Kopfzeile sonst durchsichtig und liegt über dem Inhalt.
  const solid = { headerTransparent: false, headerStyle: { backgroundColor: c.bg }, contentStyle: { backgroundColor: c.bg } };
  return (
    <Stack screenOptions={{ headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal', ...solid }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, title: '' }} />
      {/* Seitenblatt: nach unten wischen legt das Training beiseite, es läuft weiter. */}
      <Stack.Screen name="workout" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="exercises" options={{ presentation: 'modal', title: t('addExercise'), headerLeft: CancelButton }} />
      <Stack.Screen name="summary" options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="share/[id]" options={{ presentation: 'modal', title: t('shareWorkout'), headerLeft: CloseButton }} />
      <Stack.Screen name="run/index" options={{ presentation: 'modal', title: t('run'), headerLeft: CloseButton }} />
      <Stack.Screen name="run/log" options={{ presentation: 'modal', title: t('runLog'), headerBackVisible: false }} />
      <Stack.Screen name="sport/[id]" options={{ title: '' }} />
      <Stack.Screen name="sport/edit" options={{ presentation: 'modal', title: t('newSport'), headerBackVisible: false }} />
      <Stack.Screen name="sport/unit" options={{ presentation: 'modal', title: t('session'), headerBackVisible: false }} />
      <Stack.Screen name="music" options={{ presentation: 'modal', title: t('music'), headerBackVisible: false }} />
      <Stack.Screen name="run/[id]" options={{ title: t('runFromHealth') }} />
      <Stack.Screen name="progress/weeks" options={{ title: t('yourWeeks') }} />
      <Stack.Screen name="steps" options={{ title: t('steps'), fullScreenGestureEnabled: false }} />
      <Stack.Screen name="template/list" options={{ title: t('templates') }} />
      <Stack.Screen name="template/[id]" options={{ presentation: 'modal', title: t('preview'), headerLeft: CloseButton }} />
      <Stack.Screen name="template/edit" options={{ presentation: 'modal', title: t('template'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="template/target" options={{ presentation: 'formSheet', title: t('target'), sheetAllowedDetents: [0.75, 1], sheetGrabberVisible: true }} />
      <Stack.Screen name="template/import" options={{ presentation: 'modal', title: t('insertShared'), headerBackVisible: false }} />
      <Stack.Screen name="exercise/list" options={{ title: t('exercises') }} />
      <Stack.Screen name="exercise/edit" options={{ presentation: 'modal', title: t('exercise'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="absence/list" options={{ title: t('absences') }} />
      <Stack.Screen name="absence/edit" options={{ presentation: 'modal', title: t('addAbsence'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="program/list" options={{ title: t('programs') }} />
      <Stack.Screen name="program/edit" options={{ presentation: 'modal', title: t('program'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="rest" options={{ presentation: 'formSheet', title: t('restLength'), sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true }} />
      <Stack.Screen name="note" options={{ presentation: 'formSheet', title: t('noteMenu'), sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true }} />
      <Stack.Screen name="plates" options={{ presentation: 'formSheet', title: t('plates'), sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true }} />
      <Stack.Screen name="intervals" options={{ presentation: 'modal', title: t('intervals'), headerLeft: CancelButton }} />
      <Stack.Screen name="sign-in" options={{ presentation: 'modal', title: t('signIn'), headerLeft: CancelButton }} />
      <Stack.Screen name="account/index" options={{ title: t('account') }} />
      <Stack.Screen name="settings" options={{ title: t('tabSettings') }} />
      <Stack.Screen name="help" options={{ title: t('help') }} />
      <Stack.Screen name="licenses" options={{ title: t('licenses') }} />
      <Stack.Screen name="data" options={{ title: t('yourData') }} />
      <Stack.Screen name="account/register" options={{ presentation: 'modal', title: t('createAccount'), headerBackVisible: false }} />
      <Stack.Screen name="account/forgot" options={{ presentation: 'modal', title: t('forgot'), headerBackVisible: false }} />
      <Stack.Screen name="account/password" options={{ presentation: 'modal', title: t('changePassword'), headerBackVisible: false }} />
      <Stack.Screen name="account/delete" options={{ presentation: 'modal', title: t('deleteAccount'), headerBackVisible: false }} />
      <Stack.Screen name="consent" options={{ presentation: 'modal', title: t('consentTitle') }} />
      {/* Sonst ginge die Seite ab iOS 26 zurück, wenn man auf der Kurve nach rechts fährt. Vom Rand aus geht es weiter. */}
      <Stack.Screen name="progress/[id]" options={{ title: '', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="progress/list" options={{ title: t('yourExercises') }} />
      <Stack.Screen name="progress/muscles" options={{ title: t('muscles') }} />
      <Stack.Screen name="progress/records" options={{ title: t('records') }} />
      <Stack.Screen name="progress/goal" options={{ presentation: 'formSheet', title: t('weeklyGoalTitle'), sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true }} />
      <Stack.Screen name="body/index" options={{ title: t('bodyWeight'), fullScreenGestureEnabled: false }} />
      <Stack.Screen name="body/edit" options={{ presentation: 'modal', title: t('addWeight'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="photos/index" options={{ title: t('progressPhotos') }} />
      <Stack.Screen name="photos/[id]" options={{ title: '', fullScreenGestureEnabled: false }} />
      <Stack.Screen name="photos/compare" options={{ title: t('comparePhotos') }} />
      <Stack.Screen name="supplement/list" options={{ title: t('supplements') }} />
      <Stack.Screen name="supplement/edit" options={{ presentation: 'modal', title: t('newSupplement'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="supplement/refill" options={{ presentation: 'formSheet', title: t('refill'), sheetAllowedDetents: [0.6, 1], sheetGrabberVisible: true }} />
      <Stack.Screen name="nutrition/add" options={{ presentation: 'modal', title: t('addFood'), headerBackVisible: false }} />
      <Stack.Screen name="nutrition/scan" options={{ presentation: 'modal', title: t('scanBarcode'), headerBackVisible: false }} />
      <Stack.Screen name="nutrition/amount" options={{ presentation: 'modal', title: t('howMuch'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="nutrition/quick" options={{ presentation: 'modal', title: t('kcalOnly'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="nutrition/food" options={{ presentation: 'modal', title: t('newFood'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="nutrition/goals" options={{ presentation: 'modal', title: t('goals'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="nutrition/calculator" options={{ presentation: 'modal', title: t('calculateGoals'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="nutrition/plan" options={{ title: t('mealPlan') }} />
      <Stack.Screen name="nutrition/plan-edit" options={{ presentation: 'modal', title: t('mealPlan'), headerBackVisible: false, gestureEnabled: false }} />
      <Stack.Screen name="history/[id]" options={{ title: '' }} />
      <Stack.Screen name="history/edit" options={{ presentation: 'modal', title: t('editWorkout'), headerBackVisible: false, gestureEnabled: false }} />
    </Stack>
  );
}
