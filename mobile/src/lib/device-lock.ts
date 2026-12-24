import * as LocalAuthentication from 'expo-local-authentication';

/** Ohne Code am Handy gibt es nichts, womit sich etwas sperren ließe. */
export const hasDeviceLock = async () => (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;

/** Face ID oder Touch ID. Klappt das nicht, fragt iOS nach dem Code des Handys. */
export const unlockDevice = async (reason: string, cancel: string) =>
  (await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: cancel })).success;
