import ActivityKit
import ExpoModulesCore
import HealthKit

public class MovementModule: Module {
  // Nicht lazy: Mehrere Abfragen kommen gleichzeitig von verschiedenen Threads.
  private let health = HealthReader()
  private let phone = PhoneSteps()
  private var recorder: RunRecorder?

  public func definition() -> ModuleDefinition {
    Name("Movement")
    Events("onPoints", "onDenied")

    /* ---- Schritte und Läufe lesen ---- */

    Function("sources") { () -> [String: Bool] in
      ["health": HKHealthStore.isHealthDataAvailable(), "phone": PhoneSteps.isAvailable]
    }
    AsyncFunction("askHealth") { () async throws in
      try await self.health.ask()
    }
    AsyncFunction("healthSteps") { (days: Int) async throws -> [String: Double] in
      try await self.health.stepsPerDay(days)
    }
    AsyncFunction("healthRuns") { (since: Double) async throws -> [[String: Any]] in
      try await self.health.runs(since: Date(timeIntervalSince1970: since / 1000))
    }
    AsyncFunction("phoneSteps") { (days: Int) async throws -> [String: Double] in
      try await self.phone.stepsPerDay(days)
    }

    /* ---- Lauf aufzeichnen ---- */

    AsyncFunction("askLocation") { (promise: Promise) -> Void in
      self.running().ask { promise.resolve($0) }
    }.runOnQueue(.main)
    AsyncFunction("startRun") { (id: String) throws in
      try self.running().start(id)
    }.runOnQueue(.main)
    AsyncFunction("stopRun") { () -> Void in
      self.recorder?.stop()
    }.runOnQueue(.main)
    AsyncFunction("runPoints") { (id: String) -> [[Double]] in
      self.running().points(id)
    }.runOnQueue(.main)
    AsyncFunction("removeRun") { (id: String) -> Void in
      self.running().remove(id)
    }.runOnQueue(.main)
    AsyncFunction("keepRuns") { (ids: [String]) -> Void in
      self.running().keep(ids)
    }.runOnQueue(.main)

    /* ---- Sperrbildschirm ---- */

    // countsFrom in Millisekunden seit 1970, wie Date.now()
    AsyncFunction("showRun") { (title: String, countsFrom: Double?, time: String, distance: String, pace: String) async throws in
      guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
      let state = RunAttributes.ContentState(
        title: title, countsFrom: countsFrom.map { Date(timeIntervalSince1970: $0 / 1000) },
        time: time, distance: distance, pace: pace)
      let content = ActivityContent(state: state, staleDate: nil)
      if let shown = Activity<RunAttributes>.activities.first(where: { $0.activityState == .active || $0.activityState == .stale }) {
        await shown.update(content)
      } else {
        _ = try Activity.request(attributes: RunAttributes(), content: content, pushType: nil)
      }
    }
    AsyncFunction("hideRun") { () async in
      for activity in Activity<RunAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }

    OnDestroy {
      let recorder = self.recorder
      DispatchQueue.main.async { recorder?.stop() }
    }
  }

  /// CLLocationManager meldet sich nur auf dem Thread, auf dem er entstanden ist.
  private func running() -> RunRecorder {
    if let recorder { return recorder }
    let new = RunRecorder()
    new.onPoints = { [weak self] points in self?.sendEvent("onPoints", ["points": points]) }
    new.onDenied = { [weak self] in self?.sendEvent("onDenied", [:]) }
    recorder = new
    return new
  }
}
