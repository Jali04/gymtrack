import ActivityKit
import Foundation

/// Was der Countdown auf dem Sperrbildschirm weiß. Absichtlich nichts über
/// Übung, Gewicht oder Wiederholungen: Den Sperrbildschirm sieht jeder.
/// plugin.js kopiert diese Datei auch in die Erweiterung. iOS ordnet beide
/// Seiten über den Namen des Typs zu, er muss also gleich bleiben.
struct RestAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var startAt: Date
    var endAt: Date
    var title: String
    var overTitle: String
  }
}
