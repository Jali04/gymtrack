import CoreMotion
import ExpoModulesCore
import HealthKit

/// Liest nur. In Apple Health schreibt die App nichts.
final class HealthReader {
  private let store = HKHealthStore()
  private let steps = HKQuantityType(.stepCount)
  private let distance = HKQuantityType(.distanceWalkingRunning)

  /// Scheitert auch, wenn der App beim Signieren die Berechtigung für HealthKit fehlt.
  /// Ob jemand das Lesen abgelehnt hat, verrät iOS nicht: Dann kommen leere Ergebnisse.
  func ask() async throws {
    try await store.requestAuthorization(toShare: [], read: [steps, distance, HKObjectType.workoutType()])
  }

  /// Schritte je Tag. iPhone und Uhr zählt Health dabei nicht doppelt.
  func stepsPerDay(_ days: Int) async throws -> [String: Double] {
    let calendar = Days.calendar
    let today = calendar.startOfDay(for: Date())
    guard let from = calendar.date(byAdding: .day, value: 1 - days, to: today) else { return [:] }
    return try await withCheckedThrowingContinuation { done in
      let query = HKStatisticsCollectionQuery(
        quantityType: steps,
        quantitySamplePredicate: HKQuery.predicateForSamples(withStart: from, end: nil),
        options: .cumulativeSum,
        anchorDate: today,
        intervalComponents: DateComponents(day: 1))
      query.initialResultsHandler = { _, found, error in
        guard let found else {
          done.resume(throwing: error ?? HKError(.errorNoData))
          return
        }
        var result: [String: Double] = [:]
        for day in found.statistics() {
          guard let sum = day.sumQuantity() else { continue }
          result[Days.key(day.startDate)] = sum.doubleValue(for: .count()).rounded()
        }
        done.resume(returning: result)
      }
      store.execute(query)
    }
  }

  func runs(since: Date) async throws -> [[String: Any]] {
    let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [
      HKQuery.predicateForWorkouts(with: .running),
      HKQuery.predicateForSamples(withStart: since, end: nil),
    ])
    let found: [HKWorkout] = try await withCheckedThrowingContinuation { done in
      store.execute(HKSampleQuery(
        sampleType: HKObjectType.workoutType(), predicate: predicate, limit: HKObjectQueryNoLimit,
        sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)]
      ) { _, samples, error in
        if let error {
          done.resume(throwing: error)
        } else {
          done.resume(returning: samples as? [HKWorkout] ?? [])
        }
      })
    }
    return found.map { run in
      let meters = run.statistics(for: distance)?.sumQuantity()?.doubleValue(for: .meter())
      let isWatch = run.sourceRevision.productType?.hasPrefix("Watch") ?? false
      return [
        "id": run.uuid.uuidString,
        "startTime": (run.startDate.timeIntervalSince1970 * 1000).rounded(),
        "endTime": (run.endDate.timeIntervalSince1970 * 1000).rounded(),
        // Ohne Pausen
        "seconds": run.duration,
        "meters": meters ?? 0,
        "source": isWatch ? "Apple Watch" : run.sourceRevision.source.name,
      ]
    }
  }
}

/// Der Schrittzähler des iPhones. iOS gibt nur die letzten 7 Tage heraus.
final class PhoneSteps {
  private let pedometer = CMPedometer()

  static var isAvailable: Bool { CMPedometer.isStepCountingAvailable() }

  func stepsPerDay(_ days: Int) async throws -> [String: Double] {
    let calendar = Days.calendar
    let now = Date()
    let today = calendar.startOfDay(for: now)
    var result: [String: Double] = [:]
    for back in 0..<days {
      guard let from = calendar.date(byAdding: .day, value: -back, to: today),
        let next = calendar.date(byAdding: .day, value: 1, to: from) else { continue }
      let count: Double = try await withCheckedThrowingContinuation { done in
        pedometer.queryPedometerData(from: from, to: min(next, now)) { data, error in
          if let data {
            done.resume(returning: data.numberOfSteps.doubleValue)
          } else {
            done.resume(throwing: error ?? CocoaError(.featureUnsupported))
          }
        }
      }
      result[Days.key(from)] = count
    }
    return result
  }
}

/// Tage wie 2026-12-28, gleich wie dayKey in src/core/ease.ts, egal welcher Kalender eingestellt ist.
enum Days {
  static var calendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    return calendar
  }

  static func key(_ date: Date) -> String {
    let d = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0)
  }
}
