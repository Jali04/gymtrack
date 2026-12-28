import ActivityKit
import SwiftUI
import WidgetKit

/// Der laufende Lauf: Zeit groß, darunter Strecke und Tempo.
struct RunLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: RunAttributes.self) { context in
      RunView(state: context.state)
        .padding(16)
        .activityBackgroundTint(background)
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.bottom) {
          RunView(state: context.state)
        }
      } compactLeading: {
        RunIcon(state: context.state)
      } compactTrailing: {
        Text(context.state.distance)
          .font(.system(size: 15, weight: .semibold))
          .monospacedDigit()
          .foregroundStyle(accent)
      } minimal: {
        RunIcon(state: context.state)
      }
      .keylineTint(accent)
    }
  }
}

private struct RunView: View {
  let state: RunAttributes.ContentState

  var body: some View {
    VStack(spacing: 8) {
      HStack(alignment: .firstTextBaseline) {
        Text(state.title)
          .font(.headline)
          .foregroundStyle(muted)
          .lineLimit(1)
        RunTime(state: state)
          .font(.system(size: 40, weight: .bold, design: .rounded))
          .frame(maxWidth: .infinity, alignment: .trailing)
      }
      HStack {
        Text(state.distance)
        Spacer(minLength: 8)
        Text(state.pace)
      }
      .font(.title3.weight(.semibold))
      .monospacedDigit()
      .foregroundStyle(.white)
      .lineLimit(1)
      .minimumScaleFactor(0.7)
    }
    .accessibilityElement(children: .combine)
  }
}

/// iOS zählt selbst hoch, die App liefert nur Strecke und Tempo nach.
private struct RunTime: View {
  let state: RunAttributes.ContentState

  var body: some View {
    Group {
      if let from = state.countsFrom {
        Text(from, style: .timer)
      } else {
        Text(state.time)
      }
    }
    .monospacedDigit()
    .lineLimit(1)
    .minimumScaleFactor(0.6)
    .multilineTextAlignment(.trailing)
    .foregroundStyle(accent)
  }
}

private struct RunIcon: View {
  let state: RunAttributes.ContentState

  var body: some View {
    Image(systemName: state.countsFrom == nil ? "pause.fill" : "figure.run")
      .foregroundStyle(accent)
      .accessibilityLabel(state.title)
  }
}
