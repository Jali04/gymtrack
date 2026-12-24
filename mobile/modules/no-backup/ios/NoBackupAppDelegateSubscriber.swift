import ExpoModulesCore

/// Trainings und Fortschrittsfotos sind Gesundheitsdaten und gehören nicht in die
/// iCloud-Sicherung. expo-sqlite legt seine Datenbank in Documents/SQLite ab, die Fotos
/// liegen in Documents/Photos (src/lib/photo-files.ts). Ist der Ordner ausgenommen, gilt das
/// für alles darin. Läuft bei jedem Start, bevor die App die Datenbank öffnet. Der Ablauf im
/// Simulator prüft das Ergebnis.
public class NoBackupAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    for name in ["SQLite", "Photos"] {
      do {
        let documents = try FileManager.default.url(
          for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        var folder = documents.appendingPathComponent(name, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
      } catch {
        NSLog("DSCPLN: Ordner konnte nicht von der Sicherung ausgenommen werden: %@", error.localizedDescription)
      }
    }
    return true
  }
}
