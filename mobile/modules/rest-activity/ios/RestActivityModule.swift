import ActivityKit
import ExpoModulesCore

public class RestActivityModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RestActivity")

    // Zeiten in Millisekunden seit 1970, wie Date.now().
    AsyncFunction("show") { (startAt: Double, endAt: Double, title: String, overTitle: String) async throws in
      let start = Date(timeIntervalSince1970: startAt / 1000)
      let end = Date(timeIntervalSince1970: endAt / 1000)
      guard start < end, end > Date(), ActivityAuthorizationInfo().areActivitiesEnabled else { return }

      let content = ActivityContent(
        state: RestAttributes.ContentState(startAt: start, endAt: end, title: title, overTitle: overTitle),
        // Danach zeigt die Erweiterung „Pause beendet“, auch wenn die App schläft. iOS
        // schaltet aber frühestens 2 Minuten nach der letzten Änderung um. Bei kürzeren
        // Pausen steht bis dahin 0:00 da, den Ton bringt die Mitteilung pünktlich.
        staleDate: end)

      if let running = Activity<RestAttributes>.activities.first(where: {
        $0.activityState == .active || $0.activityState == .stale
      }) {
        await running.update(content)
      } else {
        _ = try Activity.request(attributes: RestAttributes(), content: content, pushType: nil)
      }
    }

    AsyncFunction("end") { () async in
      for activity in Activity<RestAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }
  }
}
