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
  lastTime: 'Letztes Mal', from: 'aus', fillFirst: 'Trag zuerst einen Wert ein.', deleteSet: 'Satz löschen', setDeleted: 'Satz gelöscht', undo: 'Rückgängig',
  next: 'Weiter', check: 'Abhaken', close: 'Schließen', cancel: 'Abbrechen', more: 'Mehr',
  note: 'Notiz', notePlaceholder: 'Notiz zu dieser Übung', noteDone: 'Fertig', pause: 'Pause', restLength: 'Pausenlänge',
  moveUp: 'Nach oben', moveDown: 'Nach unten', removeExercise: 'Übung entfernen',
  removeExerciseBody: 'Die eingetragenen Sätze gehen dabei verloren.', remove: 'Entfernen',
  restTimer: 'Pausentimer', restOver: 'Pause beendet', restOverBody: 'Der nächste Satz wartet.', skip: 'Überspringen',
  minus15: '15 Sekunden weniger', plus15: '15 Sekunden mehr', superset: 'Supersatz', nextUp: 'Weiter mit',
  newRecord: 'Neuer Rekord', record: 'Rekord',
  discard: 'Training verwerfen', discardTitle: 'Training verwerfen?', discardBody: 'Alle eingetragenen Sätze werden gelöscht.',
  finishTitle: 'Training beenden?', finishIncomplete: 'Bei {n} Sätzen steht nur das Gewicht. Sie werden nicht gespeichert.',
  finishIncompleteOne: 'Bei 1 Satz steht nur das Gewicht. Er wird nicht gespeichert.',
  finishEmpty: 'Übungen ohne Sätze werden nicht gespeichert.', nothingLogged: 'Noch kein Satz eingetragen',
  nothingLoggedBody: 'Trag mindestens einen Satz ein oder verwirf das Training.',
  finishKeep: 'Alle speichern', finishDrop: 'Nur abgehakte speichern', finishUncheckedShort: '{n} Sätze sind nicht abgehakt',
  finishUncheckedShortOne: '1 Satz ist nicht abgehakt',
  easeIn: 'Steig nach der Pause leichter ein: weniger Gewicht, weniger Sätze, über mehrere Trainings steigern. Die alten Werte sind nur zur Orientierung. Ersetzt keine ärztliche Beratung.',
  easeInSick: 'Du bist als krank eingetragen. Ruh dich aus, bis es dir wieder gut geht, und steig dann leicht ein. Bei Fieber, Brustschmerzen oder Atemnot nicht trainieren und ärztlich abklären lassen. Ersetzt keine ärztliche Beratung.',
  easeInFill: 'Die Werte sind schon älter. Trag deine eigenen ein.', warmups: 'Aufwärmen', loadingAccount: 'Deine Daten werden geladen',
  loadingFailed: 'Deine Daten konnten nicht geladen werden', retry: 'Nochmal versuchen', effort: 'Nach der Anstrengung fragen',
  effortAsk: 'Wie viele saubere Wiederholungen wären noch gegangen?', effortColumn: 'Übrig', effortLeft: '{n} übrig', effortNone: 'keine Angabe', effortChoice: '{n} Wiederholungen übrig',
  moreWeight: 'Zuletzt war noch Luft. War die Technik sauber, probier heute {weight}.', moreWeightOpen: 'Zuletzt war noch Luft. War die Technik sauber, probier heute etwas mehr Gewicht.',
  addWarmup: 'Aufwärmsätze einfügen', warmupNoWeight: 'Trag zuerst dein Arbeitsgewicht ein.', warmupTooLight: 'Bei diesem Gewicht nicht nötig.',
  plates: 'Hantelscheiben', platesSide: 'Je Seite', bar: 'Stange', barOnly: 'Nur die Stange', belowBar: 'Leichter als die Stange',
  platesMissing: '{weight} fehlen', platesNone: 'Trag zuerst ein Gewicht ein.', restAuto: 'Passend zur Übung', repsLong: 'Wiederholungen', addCount: '{n} hinzufügen',
  // Auswahl
  searchExercise: 'Übung suchen', noMatch: 'Keine Übung gefunden', addAsFree: '„{name}“ nur für heute hinzufügen',
  alreadyIn: 'Schon dabei',
  // Zusammenfassung und Verlauf
  wellDone: 'Geschafft', sets: 'Sätze', setsOne: 'Satz', volume: 'Volumen', minutesShort: 'Min.',
  records: 'Rekorde', estimated1rm: 'geschätztes 1RM', savedLocal: 'Auf diesem Gerät gespeichert',
  savedCloud: 'In deinem Konto gespeichert', savedPending: 'Auf diesem Gerät gespeichert, wird noch hochgeladen',
  savedExpired: 'Auf diesem Gerät gespeichert. Melde dich neu an, um es hochzuladen.',
  savedConsent: 'Auf diesem Gerät gespeichert. Zum Hochladen fehlt deine Einwilligung.',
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
  sessionExpired: 'Bitte melde dich neu an', noAccount: 'Ohne Konto', noAccountBody: 'Deine Trainings liegen auf diesem Gerät. Wir bekommen nichts davon. Bei einem Handywechsel kommen sie nur mit Konto mit.',
  devLocal: 'Testversion ohne Datenbank. Löschst du die App, sind die Trainings weg.',
  consentTitle: 'Einwilligung für den Cloud-Sync',
  consentIntro: 'Damit deine Daten synchronisiert werden, brauchen wir deine ausdrückliche Einwilligung. Bis dahin wird nichts in die Cloud übertragen.',
  consentAge: 'Ich bin mindestens 18 Jahre alt.', consentAccept: 'Einwilligen und synchronisieren',
  consentDecline: 'Nicht einwilligen und abmelden', consentLater: 'Später entscheiden', privacy: 'Datenschutzerklärung', imprint: 'Impressum',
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
  lastTime: 'Last time', from: 'from', fillFirst: 'Enter a value first.', deleteSet: 'Delete set', setDeleted: 'Set deleted', undo: 'Undo',
  next: 'Next', check: 'Check off', close: 'Close', cancel: 'Cancel', more: 'More',
  note: 'Note', notePlaceholder: 'Note for this exercise', noteDone: 'Done', pause: 'Rest', restLength: 'Rest length',
  moveUp: 'Move up', moveDown: 'Move down', removeExercise: 'Remove exercise',
  removeExerciseBody: 'The sets you entered will be lost.', remove: 'Remove',
  restTimer: 'Rest timer', restOver: 'Rest is over', restOverBody: 'Your next set is waiting.', skip: 'Skip',
  minus15: '15 seconds less', plus15: '15 seconds more', superset: 'Superset', nextUp: 'Next up',
  newRecord: 'New record', record: 'Record',
  discard: 'Discard workout', discardTitle: 'Discard workout?', discardBody: 'All sets you entered will be deleted.',
  finishTitle: 'Finish workout?', finishIncomplete: '{n} sets only have a weight. They will not be saved.',
  finishIncompleteOne: '1 set only has a weight. It will not be saved.',
  finishEmpty: 'Exercises without sets are not saved.', nothingLogged: 'No set entered yet',
  nothingLoggedBody: 'Enter at least one set or discard the workout.',
  finishKeep: 'Save all', finishDrop: 'Save checked sets only', finishUncheckedShort: '{n} sets are not checked off',
  finishUncheckedShortOne: '1 set is not checked off',
  easeIn: 'Ease back in after your break: less weight, fewer sets, and build up over several workouts. Your old numbers are for reference only. Not a substitute for medical advice.',
  easeInSick: 'You are marked as sick. Rest until you feel well again, then ease back in. With fever, chest pain or shortness of breath, do not train and see a doctor. Not a substitute for medical advice.',
  easeInFill: 'These numbers are older. Enter your own.', warmups: 'Warm-up', loadingAccount: 'Loading your data',
  loadingFailed: 'Your data could not be loaded', retry: 'Try again', effort: 'Ask about effort',
  effortAsk: 'How many more clean reps could you have done?', effortColumn: 'Left', effortLeft: '{n} left', effortNone: 'not set', effortChoice: '{n} reps left',
  moreWeight: 'You had reps to spare last time. If your form was solid, try {weight} today.', moreWeightOpen: 'You had reps to spare last time. If your form was solid, try a little more weight today.',
  addWarmup: 'Add warm-up sets', warmupNoWeight: 'Enter your working weight first.', warmupTooLight: 'Not needed at this weight.',
  plates: 'Plates', platesSide: 'Per side', bar: 'Bar', barOnly: 'Just the bar', belowBar: 'Lighter than the bar',
  platesMissing: '{weight} short', platesNone: 'Enter a weight first.', restAuto: 'Matched to the exercise', repsLong: 'reps', addCount: 'Add {n}',
  searchExercise: 'Search exercise', noMatch: 'No exercise found', addAsFree: 'Add “{name}” just for today',
  alreadyIn: 'Already added',
  wellDone: 'Well done', sets: 'Sets', setsOne: 'Set', volume: 'Volume', minutesShort: 'min',
  records: 'Records', estimated1rm: 'estimated 1RM', savedLocal: 'Saved on this device',
  savedCloud: 'Saved to your account', savedPending: 'Saved on this device, upload pending',
  savedExpired: 'Saved on this device. Sign in again to upload it.',
  savedConsent: 'Saved on this device. Your consent is needed to upload it.',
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
  sessionExpired: 'Please sign in again', noAccount: 'No account', noAccountBody: 'Your workouts are stored on this device. We receive none of them. They only move to a new phone if you have an account.',
  devLocal: 'Test version without a database. Deleting the app deletes the workouts.',
  consentTitle: 'Consent for cloud sync',
  consentIntro: 'To sync your data we need your explicit consent. Until then nothing is sent to the cloud.',
  consentAge: 'I am at least 18 years old.', consentAccept: 'Consent and sync',
  consentDecline: 'Decline and sign out', consentLater: 'Decide later', privacy: 'Privacy policy', imprint: 'Imprint',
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
