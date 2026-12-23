import ActivityKit
import SwiftUI
import WidgetKit

@main
struct RestWidgetBundle: WidgetBundle {
  var body: some Widget {
    RestLiveActivity()
  }
}

// Farben wie im dunklen Design der App (src/ui/theme.ts).
private let accent = Color(red: 200 / 255, green: 241 / 255, blue: 53 / 255)
private let background = Color(red: 9 / 255, green: 9 / 255, blue: 11 / 255)
private let muted = Color(red: 161 / 255, green: 161 / 255, blue: 170 / 255)

struct RestLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: RestAttributes.self) { context in
      LockScreenView(state: context.state, isOver: context.isStale)
        .padding(16)
        .activityBackgroundTint(background)
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) {
          LockScreenView(state: context.state, isOver: context.isStale)
        }
      } compactLeading: {
        StatusIcon(state: context.state, isOver: context.isStale)
      } compactTrailing: {
        if !context.isStale {
          // Ohne feste Breite macht iOS die Insel so breit wie möglich.
          Countdown(state: context.state)
            .font(.system(size: 15, weight: .semibold))
            .frame(width: 48)
        }
      } minimal: {
        StatusIcon(state: context.state, isOver: context.isStale)
      }
      .keylineTint(accent)
    }
  }
}

private struct LockScreenView: View {
  let state: RestAttributes.ContentState
  let isOver: Bool

  var body: some View {
    if isOver {
      HStack(spacing: 10) {
        Image(systemName: "checkmark.circle.fill")
          .foregroundStyle(accent)
          .accessibilityHidden(true)
        Text(state.overTitle)
          .foregroundStyle(.white)
        Spacer(minLength: 0)
      }
      .font(.title2.weight(.semibold))
      .lineLimit(2)
      .minimumScaleFactor(0.7)
    } else {
      VStack(spacing: 10) {
        HStack(alignment: .firstTextBaseline) {
          Text(state.title)
            .font(.headline)
            .foregroundStyle(muted)
            .lineLimit(1)
          Countdown(state: state)
            .font(.system(size: 40, weight: .bold, design: .rounded))
            .frame(maxWidth: .infinity, alignment: .trailing)
        }
        .accessibilityElement(children: .combine)
        ProgressView(timerInterval: state.startAt...state.endAt, countsDown: true) {
          EmptyView()
        } currentValueLabel: {
          EmptyView()
        }
        .tint(accent)
        .accessibilityHidden(true)
      }
    }
  }
}

/// iOS zählt selbst herunter, die App muss dafür nicht laufen.
private struct Countdown: View {
  let state: RestAttributes.ContentState

  var body: some View {
    Text(timerInterval: state.startAt...state.endAt, countsDown: true)
      .monospacedDigit()
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      .multilineTextAlignment(.trailing)
      .foregroundStyle(accent)
  }
}

private struct StatusIcon: View {
  let state: RestAttributes.ContentState
  let isOver: Bool

  var body: some View {
    Image(systemName: isOver ? "checkmark.circle.fill" : "timer")
      .foregroundStyle(accent)
      .accessibilityLabel(isOver ? state.overTitle : state.title)
  }
}
