import CoreLocation
import ExpoModulesCore

/// Zeichnet GPS-Punkte auf, nur zwischen start und stop. Strecke und Tempo rechnet
/// src/core/run.ts aus. Jeder Punkt steht sofort in einer Datei auf dem Gerät: Beendet iOS
/// die App mitten im Lauf, geht nichts verloren. Alle Aufrufe kommen auf dem Haupt-Thread.
final class RunRecorder: NSObject, CLLocationManagerDelegate {
  var onPoints: (([[Double]]) -> Void)?
  var onDenied: (() -> Void)?

  private let manager = CLLocationManager()
  private var file: FileHandle?
  private var recording: String?
  private var waiting: [(String) -> Void] = []
  /// CLBackgroundActivitySession, gibt es erst ab iOS 17
  private var background: AnyObject?

  override init() {
    super.init()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyBest
    manager.distanceFilter = kCLDistanceFilterNone
    manager.activityType = .fitness
    // Sonst hält iOS an der Ampel an und fängt nicht zuverlässig wieder an.
    manager.pausesLocationUpdatesAutomatically = false
  }

  var status: String {
    switch manager.authorizationStatus {
    case .notDetermined: return "unasked"
    case .authorizedAlways, .authorizedWhenInUse:
      return manager.accuracyAuthorization == .fullAccuracy ? "granted" : "reduced"
    default: return "denied"
    }
  }

  func ask(_ done: @escaping (String) -> Void) {
    guard manager.authorizationStatus == .notDetermined else { return done(status) }
    waiting.append(done)
    manager.requestWhenInUseAuthorization()
  }

  /// Nur bei offener App: Mit „Beim Verwenden der App“ darf iOS sonst ablehnen.
  func start(_ id: String) throws {
    if recording == id { return }
    stop()
    let url = try Self.url(id)
    if !FileManager.default.fileExists(atPath: url.path) {
      // Auch bei gesperrtem Handy beschreibbar
      FileManager.default.createFile(
        atPath: url.path, contents: nil,
        attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
    }
    let handle = try FileHandle(forWritingTo: url)
    try handle.seekToEnd()
    file = handle
    recording = id
    if #available(iOS 17.0, *) { background = CLBackgroundActivitySession() }
    manager.allowsBackgroundLocationUpdates = true
    manager.showsBackgroundLocationIndicator = true
    manager.startUpdatingLocation()
  }

  func stop() {
    manager.stopUpdatingLocation()
    manager.allowsBackgroundLocationUpdates = false
    if #available(iOS 17.0, *) { (background as? CLBackgroundActivitySession)?.invalidate() }
    background = nil
    try? file?.close()
    file = nil
    recording = nil
  }

  func points(_ id: String) -> [[Double]] {
    guard let url = try? Self.url(id), let text = try? String(contentsOf: url, encoding: .utf8) else { return [] }
    // Die letzte Zeile kann nach einem Absturz unvollständig sein.
    return text.split(separator: "\n").compactMap { line in
      let values = line.split(separator: ",").compactMap { Double($0) }
      return values.count == 4 ? values : nil
    }
  }

  func remove(_ id: String) {
    if recording == id { stop() }
    if let url = try? Self.url(id) { try? FileManager.default.removeItem(at: url) }
  }

  /// Löscht liegen gebliebene Punkte, zu denen es keinen Lauf mehr gibt.
  func keep(_ ids: [String]) {
    guard let folder = try? Self.folder(),
      let files = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else { return }
    for file in files where !ids.contains(file.deletingPathExtension().lastPathComponent) {
      try? FileManager.default.removeItem(at: file)
    }
  }

  // MARK: CLLocationManagerDelegate

  func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
    guard recording != nil else { return }
    let points = locations.filter { $0.horizontalAccuracy >= 0 }.map { place in
      [
        (place.timestamp.timeIntervalSince1970 * 1000).rounded(),
        place.coordinate.latitude, place.coordinate.longitude, place.horizontalAccuracy,
      ]
    }
    guard !points.isEmpty else { return }
    let lines = points.map { $0.map { String($0) }.joined(separator: ",") + "\n" }.joined()
    try? file?.write(contentsOf: Data(lines.utf8))
    onPoints?(points)
  }

  func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
    // Ohne Empfang meldet iOS „noch unbekannt“ und sucht weiter.
    if (error as? CLError)?.code == .denied { denied() }
  }

  func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    guard manager.authorizationStatus != .notDetermined else { return }
    let answer = status
    let asked = waiting
    waiting = []
    asked.forEach { $0(answer) }
    if answer == "denied" { denied() }
  }

  private func denied() {
    guard recording != nil else { return }
    stop()
    onDenied?()
  }

  /// Die Kennung erzeugt die App selbst (uid).
  private static func url(_ id: String) throws -> URL {
    guard !id.isEmpty, id.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) }) else { throw CocoaError(.fileNoSuchFile) }
    return try folder().appendingPathComponent("\(id).csv")
  }

  /// Ausgenommen von der iCloud-Sicherung
  private static func folder() throws -> URL {
    var folder = try FileManager.default
      .url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("Run", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try folder.setResourceValues(values)
    return folder
  }
}
