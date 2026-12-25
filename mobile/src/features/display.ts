/**
 * Rundung der Bildschirmecken. iOS verrät sie nicht, die Höhe der Statusleiste passt aber
 * zur Bauart. Lieber etwas zu klein: Dann fehlt höchstens ein Stück Rand in der Ecke.
 */
export function displayRadius(statusBar: number): number {
  if (statusBar >= 62) return 62;
  if (statusBar >= 59) return 55;
  if (statusBar >= 50) return 44;
  if (statusBar >= 48) return 41;
  if (statusBar >= 47) return 47;
  return statusBar >= 44 ? 39 : 0;
}
