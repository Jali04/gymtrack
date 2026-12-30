import type { ExpoConfig } from 'expo/config';

import { resolveEnvironment } from './config/environments';

const environment = resolveEnvironment(process.env);
const isProduction = environment.variant === 'production';

// Die endgültige App-ID ist nach dem ersten Store-Upload nicht mehr änderbar
// und noch nicht entschieden. Die private App (mobile-privat.yml) nutzt eine vorläufige.
const DEV_APP_ID = 'app.dscpln.dev';
function appId(): string {
  if (!isProduction) return DEV_APP_ID;
  const id = process.env.DSCPLN_APP_ID;
  if (!id) throw new Error('DSCPLN_APP_ID fehlt: Die endgültige App-ID ist noch nicht festgelegt.');
  // Mit derselben ID würde sie die Dev-App ersetzen und deren Testdaten übernehmen.
  if (id === DEV_APP_ID) throw new Error('Die App mit der echten Datenbank braucht eine andere App-ID als die Dev-App.');
  return id;
}

// Der deutsche Text steht in config/locales.
const CAMERA = 'DSCPLN uses the camera to scan food barcodes and to take progress photos. The images are not uploaded.';
const FACE_ID = 'DSCPLN shows your progress photos only after Face ID.';
const HEALTH = 'DSCPLN shows your steps and runs from Apple Health. The app only reads them and uploads nothing unless you add a run to your workouts.';
const MOTION = 'DSCPLN shows how many steps your iPhone has counted. They stay on this phone.';
const SAVE_IMAGE = 'DSCPLN saves the image of your workout to your photos when you choose “Save Image”. This does not give the app access to your other photos.';
const LOCATION = 'DSCPLN measures distance and pace, only while you record a run. Your route stays on this phone unless you share it as an image yourself.';

const config: ExpoConfig = {
  name: isProduction ? 'DSCPLN' : 'DSCPLN Dev',
  slug: 'dscpln',
  version: '0.1.0',
  orientation: 'portrait',
  icon: isProduction ? './assets/icon.png' : './assets/icon-dev.png',
  scheme: isProduction ? 'dscpln' : 'dscpln-dev',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: appId(),
    buildNumber: process.env.DSCPLN_BUILD_NUMBER || '1',
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CFBundleAllowMixedLocalizations: true,
      NSHealthShareUsageDescription: HEALTH,
      NSMotionUsageDescription: MOTION,
      // Für „Bild sichern“ im Teilen-Menü. Ohne den Text beendet iOS die App.
      NSPhotoLibraryAddUsageDescription: SAVE_IMAGE,
      NSLocationWhenInUseUsageDescription: LOCATION,
      // Damit ein Lauf bei gesperrtem Handy weiterläuft. „Immer“ fragt die App nie.
      UIBackgroundModes: ['location'],
    },
    // Nur lesen. Beim Selbstinstallieren entscheidet die Signatur, ob iOS sie gelten lässt. Ohne sie
    // zählt der Schrittzähler des iPhones (src/state/steps.ts).
    entitlements: { 'com.apple.developer.healthkit': true },
    // Apple liest die Angaben statisch gelinkter Pakete nicht zuverlässig. Deshalb stehen hier alle Gründe
    // aus den mitgelieferten PrivacyInfo.xcprivacy, tests/licenses.test.ts vergleicht sie.
    privacyManifests: {
      // Muss zum Privacy Label im App Store passen. Fotos fehlen, sie bleiben auf dem Gerät.
      // Barcodes und Suchbegriffe gehen ohne Konto an Open Food Facts.
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: ['EmailAddress', 'UserID', 'Health', 'Fitness', 'OtherUserContent', 'SearchHistory'].map((type) => ({
        NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
        NSPrivacyCollectedDataTypeLinked: type !== 'SearchHistory',
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
      })),
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['0A2A.1', '3B52.1', 'C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['85F4.1', 'E174.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
      ],
    },
  },
  android: {
    package: appId(),
    // Keine Gesundheitsdaten in die Google-Sicherung.
    allowBackup: false,
    adaptiveIcon: { backgroundColor: '#09090b', foregroundImage: './assets/icon-maskable.png' },
  },
  // Texte, die iOS selbst zeigt. Der Ordner zählt im Mac-Build zum Schlüssel des Zwischenspeichers.
  locales: { de: './config/locales/de.json', en: './config/locales/en.json' },
  web: { output: 'single' },
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-localization',
    // Den Schlüsselbund liest die App ohne Face ID, die Fotos zeigt sie erst danach.
    ['expo-secure-store', { faceIDPermission: FACE_ID }],
    ['expo-local-authentication', { faceIDPermission: FACE_ID }],
    // Die Auswahl gehört iOS und braucht keine Erlaubnis für die ganze Mediathek.
    ['expo-image-picker', { photosPermission: false, cameraPermission: CAMERA, microphonePermission: false }],
    // Nur lokale Mitteilungen (Pausentimer). Ohne Push-Berechtigung lässt sich
    // die App auch mit einer kostenlosen Apple-ID signieren.
    ['expo-notifications', { enableRemoteNotifications: false }],
    // Barcodes und Fortschrittsfotos. Ohne die Angaben kämen Texte und Rechte fürs Mikrofon dazu.
    ['expo-camera', {
      cameraPermission: CAMERA,
      microphonePermission: false,
      recordAudioAndroid: false,
      // EAN und UPC liest iOS selbst, ohne ZXing. Auf Android fehlt damit der Scanner: Dort bräuchte es
      // Google ML Kit, das Gerätedaten an Google sendet. Vor dem ersten Android-Build entscheiden.
      barcodeScannerEnabled: false,
    }],
    './modules/rest-activity/plugin',
    ['expo-splash-screen', { backgroundColor: '#09090b', image: './assets/icon.png', imageWidth: 120 }],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: { environment },
};

export default config;
