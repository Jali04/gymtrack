import ActivityKit
import Foundation

/// Was beim Laufen auf dem Sperrbildschirm steht: Zeit, Strecke und Tempo, nie ein Ort.
/// modules/rest-activity/plugin.js kopiert diese Datei auch in die Erweiterung. iOS ordnet
/// beide Seiten über den Namen des Typs zu, er muss also gleich bleiben.
struct RunAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var title: String
    /// Ab hier zählt iOS selbst hoch, Pausen sind schon abgezogen. nil = Pause
    var countsFrom: Date?
    /// Gelaufene Zeit als Text, für die Pause
    var time: String
    var distance: String
    var pace: String
  }
}
