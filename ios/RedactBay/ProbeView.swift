import SwiftUI

/// Feasibility probe only; the product UI is designed separately.
struct ProbeView: View {
  @StateObject private var probe = Probe()

  var body: some View {
    NavigationStack {
      List(probe.results) { r in
        VStack(alignment: .leading, spacing: 4) {
          HStack {
            Text(r.step).font(.headline)
            if let s = r.source { Text(s.rawValue).font(.caption).padding(.horizontal, 6).background(.quaternary, in: Capsule()) }
            if let ms = r.ms { Text("\(ms) ms").font(.caption).foregroundStyle(.secondary) }
          }
          Text(r.detail).font(.caption.monospaced()).textSelection(.enabled)
        }
      }
      .navigationTitle("RedactBay probe")
      .toolbar { Button("Run") { Task { await probe.runAll() } } }
      .task {
        if ProcessInfo.processInfo.arguments.contains("-autorun") {
          await probe.runAll()
          if ProcessInfo.processInfo.arguments.contains("-exit") { exit(0) }
        }
      }
    }
  }
}
