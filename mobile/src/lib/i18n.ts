import { getLocales } from 'expo-localization';

import type { Lang } from '../core/format';

const de = {
  tabTraining: 'Training', tabHistory: 'Verlauf', tabSettings: 'Einstellungen',
  // Start
  today: 'Heute', restDay: 'Ruhetag', restDayBody: 'Heute steht nichts im Plan.', start: 'Starten',
  freeWorkout: 'Freies Training', repeatLast: 'Letztes wiederholen', templates: 'Vorlagen',
  exercisesCount: '{n} Übungen', exerciseCount: '1 Übung', running: 'Training läuft', resume: 'Weiter',
  noTemplates: 'Deine Vorlagen aus der Web-App erscheinen hier, sobald du angemeldet bist.',
  noTemplatesAccount: 'Du hast noch keine Vorlagen. Anlegen kannst du sie im Moment in der Web-App.',
  // Training
  workout: 'Training', finish: 'Fertig', addExercise: 'Übung hinzufügen', addSet: 'Satz',
  emptyWorkout: 'Womit fängst du an?', emptyWorkoutBody: 'Füge deine erste Übung hinzu.',
  set: 'Satz', weight: 'Gewicht', reps: 'Wdh.', km: 'km', time: 'Zeit', minutes: 'Minuten', hold: 'Halten',
  duration: 'Dauer', done: 'Erledigt', kindN: 'Normaler Satz', kindW: 'Aufwärmsatz', kindD: 'Dropsatz',
  lastTime: 'Letztes Mal', from: 'aus', fillFirst: 'Trag zuerst einen Wert ein.', deleteSet: 'Satz löschen',
  next: 'Weiter', check: 'Abhaken', close: 'Schließen', cancel: 'Abbrechen', save: 'Sichern', more: 'Mehr',
  note: 'Notiz', notePlaceholder: 'Notiz zu dieser Übung', pause: 'Pause', restLength: 'Pausenlänge',
  moveUp: 'Nach oben', moveDown: 'Nach unten', removeExercise: 'Übung entfernen',
  removeExerciseBody: 'Die eingetragenen Sätze gehen dabei verloren.', remove: 'Entfernen',
  restTimer: 'Pausentimer', restOver: 'Pause beendet', restOverBody: 'Der nächste Satz wartet.', skip: 'Überspringen',
  minus15: '15 Sekunden weniger', plus15: '15 Sekunden mehr', superset: 'Supersatz', nextUp: 'Weiter mit',
  newRecord: 'Neuer Rekord', record: 'Rekord',
  discard: 'Training verwerfen', discardTitle: 'Training verwerfen?', discardBody: 'Alle eingetragenen Sätze werden gelöscht.',
  finishTitle: 'Training beenden?', finishUnchecked: '{n} Sätze sind nicht abgehakt. Sie werden trotzdem gespeichert.',
  finishUncheckedOne: '1 Satz ist nicht abgehakt. Er wird trotzdem gespeichert.',
  finishEmpty: 'Übungen ohne Sätze werden nicht gespeichert.', nothingLogged: 'Noch kein Satz eingetragen',
  nothingLoggedBody: 'Trag mindestens einen Satz ein oder verwirf das Training.',
  finishKeep: 'Alle speichern', finishDrop: 'Nur abgehakte speichern', finishUncheckedShort: '{n} Sätze sind nicht abgehakt',
  finishUncheckedShortOne: '1 Satz ist nicht abgehakt', continueWorkout: 'Weiter trainieren',
  easeIn: 'Nach der Pause leichter einsteigen. Die alten Werte siehst du zur Orientierung, eingetragen werden sie nicht von selbst. Ersetzt keine ärztliche Beratung.',
  easeInFill: 'Wähl dein Gewicht nach der Pause selbst.', warmups: 'Aufwärmen', loadingAccount: 'Deine Daten werden geladen',
  loadingFailed: 'Deine Daten konnten nicht geladen werden', retry: 'Nochmal versuchen', effort: 'Anstrengung je Satz (RPE)',
  effortRir: 'Anstrengung je Satz (RIR)', addCount: '{n} hinzufügen', plannedSets: '{done} von {all}',
  // Auswahl
  searchExercise: 'Übung suchen', noMatch: 'Keine Übung gefunden', addAsFree: '„{name}“ nur für heute hinzufügen',
  alreadyIn: 'Schon dabei',
  // Zusammenfassung und Verlauf
  wellDone: 'Geschafft', sets: 'Sätze', setsOne: 'Satz', volume: 'Volumen', exercises: 'Übungen', minutesShort: 'Min.',
  records: 'Rekorde', estimated1rm: 'geschätztes 1RM', savedLocal: 'Auf diesem Gerät gespeichert',
  savedCloud: 'In deinem Konto gespeichert', savedPending: 'Wird hochgeladen, sobald du online bist',
  noHistory: 'Noch keine Trainings', noHistoryBody: 'Dein erstes Training erscheint hier.', notUploaded: 'Noch nicht hochgeladen',
  warmupShort: 'W', dropShort: 'D',
  // Konto
  account: 'Konto', signIn: 'Anmelden', signOut: 'Abmelden', email: 'E-Mail', password: 'Passwort',
  signInIntro: 'Melde dich mit deinem DSCPLN-Konto an. Vorlagen und frühere Trainings sind dann sofort da.',
  signInFailed: 'E-Mail oder Passwort stimmt nicht.', signInUnconfirmed: 'Bitte bestätige zuerst deine E-Mail-Adresse.',
  signInOffline: 'Keine Verbindung. Bitte versuch es noch einmal.', tooMany: 'Zu viele Versuche. Bitte warte kurz.',
  forgot: 'Passwort vergessen', createAccount: 'Konto erstellen', finishFirst: 'Beende zuerst dein laufendes Training.',
  signOutTitle: 'Abmelden?', signOutBody: 'Deine Daten bleiben in deinem Konto.',
  signOutPending: '{n} Trainings sind noch nicht hochgeladen. Sie bleiben auf diesem Gerät und werden hochgeladen, wenn du dich hier wieder anmeldest.',
  signOutPendingOne: '1 Training ist noch nicht hochgeladen. Es bleibt auf diesem Gerät und wird hochgeladen, wenn du dich hier wieder anmeldest.',
  sessionExpired: 'Bitte melde dich neu an', noAccount: 'Ohne Konto', noAccountBody: 'Alles bleibt nur auf diesem Gerät.',
  devLocal: 'Testversion ohne Datenbank. Alles bleibt nur auf diesem Gerät.',
  consentTitle: 'Einwilligung für den Cloud-Sync',
  consentIntro: 'Damit deine Daten synchronisiert werden, brauchen wir deine ausdrückliche Einwilligung. Bis dahin bleibt alles nur auf diesem Gerät.',
  consentAge: 'Ich bin mindestens 18 Jahre alt.', consentAccept: 'Einwilligen und synchronisieren',
  consentDecline: 'Nicht einwilligen', privacy: 'Datenschutzerklärung', imprint: 'Impressum',
  sync: 'Abgleich', syncNow: 'Jetzt abgleichen', syncing: 'Wird abgeglichen …', syncedAt: 'Zuletzt {when}',
  never: 'Noch nie', syncFailed: 'Abgleich fehlgeschlagen. Deine Daten sind auf dem Gerät sicher.', syncConsent: 'Einwilligung fehlt',
  pendingUploads: '{n} noch nicht hochgeladen',
  adopt: '{n} Trainings ins Konto übernehmen', adoptOne: '1 Training ins Konto übernehmen',
  adoptBody: 'Diese Trainings hast du ohne Konto eingetragen.', adoptConfirm: 'Übernehmen',
  // Einstellungen
  language: 'Sprache', unit: 'Einheit', restSound: 'Ton am Ende der Pause', about: 'Über DSCPLN', version: 'Version',
  notificationsOff: 'Mitteilungen sind aus', notificationsOffBody: 'Ohne sie meldet sich die Pause bei gesperrtem Handy nicht.',
  openSettings: 'Öffnen', disclaimer: 'DSCPLN ist kein Medizinprodukt und ersetzt keinen ärztlichen Rat.',
};

export type TextKey = keyof typeof de;

const en: Record<TextKey, string> = {
  tabTraining: 'Workout', tabHistory: 'History', tabSettings: 'Settings',
  today: 'Today', restDay: 'Rest day', restDayBody: 'Nothing planned for today.', start: 'Start',
  freeWorkout: 'Free workout', repeatLast: 'Repeat last', templates: 'Templates',
  exercisesCount: '{n} exercises', exerciseCount: '1 exercise', running: 'Workout in progress', resume: 'Resume',
  noTemplates: 'Your templates from the web app appear here once you are signed in.',
  noTemplatesAccount: 'You have no templates yet. For now you can create them in the web app.',
  workout: 'Workout', finish: 'Finish', addExercise: 'Add exercise', addSet: 'Set',
  emptyWorkout: 'What are you starting with?', emptyWorkoutBody: 'Add your first exercise.',
  set: 'Set', weight: 'Weight', reps: 'Reps', km: 'km', time: 'Time', minutes: 'Minutes', hold: 'Hold',
  duration: 'Duration', done: 'Done', kindN: 'Normal set', kindW: 'Warm-up set', kindD: 'Drop set',
  lastTime: 'Last time', from: 'from', fillFirst: 'Enter a value first.', deleteSet: 'Delete set',
  next: 'Next', check: 'Check off', close: 'Close', cancel: 'Cancel', save: 'Save', more: 'More',
  note: 'Note', notePlaceholder: 'Note for this exercise', pause: 'Rest', restLength: 'Rest length',
  moveUp: 'Move up', moveDown: 'Move down', removeExercise: 'Remove exercise',
  removeExerciseBody: 'The sets you entered will be lost.', remove: 'Remove',
  restTimer: 'Rest timer', restOver: 'Rest is over', restOverBody: 'Your next set is waiting.', skip: 'Skip',
  minus15: '15 seconds less', plus15: '15 seconds more', superset: 'Superset', nextUp: 'Next up',
  newRecord: 'New record', record: 'Record',
  discard: 'Discard workout', discardTitle: 'Discard workout?', discardBody: 'All sets you entered will be deleted.',
  finishTitle: 'Finish workout?', finishUnchecked: '{n} sets are not checked off. They will be saved anyway.',
  finishUncheckedOne: '1 set is not checked off. It will be saved anyway.',
  finishEmpty: 'Exercises without sets are not saved.', nothingLogged: 'No set entered yet',
  nothingLoggedBody: 'Enter at least one set or discard the workout.',
  finishKeep: 'Save all', finishDrop: 'Save checked sets only', finishUncheckedShort: '{n} sets are not checked off',
  finishUncheckedShortOne: '1 set is not checked off', continueWorkout: 'Keep training',
  easeIn: 'Ease back in after your break. Your old numbers are shown for reference and are not filled in for you. Not a substitute for medical advice.',
  easeInFill: 'Choose your own weight after the break.', warmups: 'Warm-up', loadingAccount: 'Loading your data',
  loadingFailed: 'Your data could not be loaded', retry: 'Try again', effort: 'Effort per set (RPE)',
  effortRir: 'Effort per set (RIR)', addCount: 'Add {n}', plannedSets: '{done} of {all}',
  searchExercise: 'Search exercise', noMatch: 'No exercise found', addAsFree: 'Add “{name}” just for today',
  alreadyIn: 'Already added',
  wellDone: 'Well done', sets: 'Sets', setsOne: 'Set', volume: 'Volume', exercises: 'Exercises', minutesShort: 'min',
  records: 'Records', estimated1rm: 'estimated 1RM', savedLocal: 'Saved on this device',
  savedCloud: 'Saved to your account', savedPending: 'Uploads as soon as you are online',
  noHistory: 'No workouts yet', noHistoryBody: 'Your first workout will appear here.', notUploaded: 'Not uploaded yet',
  warmupShort: 'W', dropShort: 'D',
  account: 'Account', signIn: 'Sign in', signOut: 'Sign out', email: 'Email', password: 'Password',
  signInIntro: 'Sign in with your DSCPLN account. Your templates and past workouts are there right away.',
  signInFailed: 'Email or password is incorrect.', signInUnconfirmed: 'Please confirm your email address first.',
  signInOffline: 'No connection. Please try again.', tooMany: 'Too many attempts. Please wait a moment.',
  forgot: 'Forgot password', createAccount: 'Create account', finishFirst: 'Finish your current workout first.',
  signOutTitle: 'Sign out?', signOutBody: 'Your data stays in your account.',
  signOutPending: '{n} workouts are not uploaded yet. They stay on this device and upload when you sign in here again.',
  signOutPendingOne: '1 workout is not uploaded yet. It stays on this device and uploads when you sign in here again.',
  sessionExpired: 'Please sign in again', noAccount: 'No account', noAccountBody: 'Everything stays on this device only.',
  devLocal: 'Test version without a database. Everything stays on this device only.',
  consentTitle: 'Consent for cloud sync',
  consentIntro: 'To sync your data we need your explicit consent. Until then everything stays on this device only.',
  consentAge: 'I am at least 18 years old.', consentAccept: 'Consent and sync',
  consentDecline: 'Do not consent', privacy: 'Privacy policy', imprint: 'Imprint',
  sync: 'Sync', syncNow: 'Sync now', syncing: 'Syncing …', syncedAt: 'Last {when}',
  never: 'Never', syncFailed: 'Sync failed. Your data is safe on this device.', syncConsent: 'Consent missing',
  pendingUploads: '{n} not uploaded yet',
  adopt: 'Move {n} workouts to your account', adoptOne: 'Move 1 workout to your account',
  adoptBody: 'You logged these workouts without an account.', adoptConfirm: 'Move',
  language: 'Language', unit: 'Unit', restSound: 'Sound when rest ends', about: 'About DSCPLN', version: 'Version',
  notificationsOff: 'Notifications are off', notificationsOffBody: 'Without them you get no alert when the phone is locked.',
  openSettings: 'Open', disclaimer: 'DSCPLN is not a medical device and does not replace medical advice.',
};

const TEXTS = { de, en };

export const deviceLang = (): Lang => (getLocales()[0]?.languageCode === 'de' ? 'de' : 'en');

let current: Lang = deviceLang();
export const setLang = (lang: Lang) => {
  current = lang;
};
export const getLang = () => current;

export function t(key: TextKey, vars: Record<string, string | number> = {}): string {
  return TEXTS[current][key].replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
}

export const locale = () => (current === 'de' ? 'de-DE' : 'en-GB');
