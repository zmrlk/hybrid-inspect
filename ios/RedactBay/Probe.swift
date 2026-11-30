import FirebaseAILogic
import FirebaseAuth
import Foundation
import FoundationModels

/// Card fields produced by both the on-device model and Gemini, so the two answers compare.
@Generable
struct ServiceCard: Codable {
  @Guide(description: "Device make and model, or null when not stated") var equipment: String?
  @Guide(description: "Serial number exactly as written, or null") var serialNumber: String?
  @Guide(description: "Problem reported, or null") var symptom: String?
  @Guide(description: "Work the technician already did, or null") var workDone: String?
}

@Generable
struct PhotoReview: Codable {
  @Guide(description: "Whether the device nameplate is readable") var nameplateReadable: Bool
  @Guide(description: "Each personal data item visible in the photo: face, name badge, phone number, address")
  var personalData: [String]
  var card: ServiceCard
}

/// Which model answered; set by the code path that chose the model, since FirebaseAI on Apple
/// platforms has no inferenceSource field.
enum Source: String { case onDevice = "on_device", inCloud = "in_cloud" }

struct ProbeResult: Identifiable {
  let id = UUID()
  let step: String
  let source: Source?
  let ms: Int?
  let detail: String
}

@MainActor
final class Probe: ObservableObject {
  @Published var results: [ProbeResult] = []
  static let note = "Halvorn HX-1200 pump, serial HX1200-26-0624, seal leaking after warm-up, replaced inlet filter."
  static let cloudModel = "gemini-3.5-flash-lite"

  func runAll() async {
    results = []
    let model = SystemLanguageModel.default
    add("Apple model", nil, nil, "availability: \(model.availability), vision: \(model.capabilities.contains(.vision))")
    await signIn()
    await textToCard(local: model)
    await photoReview(local: model)
  }

  private func signIn() async {
    do {
      let user = try await Auth.auth().signInAnonymously().user
      add("Anonymous sign-in", nil, nil, "ok, uid length \(user.uid.count)")
    } catch {
      add("Anonymous sign-in", nil, nil, "error: \(error.localizedDescription)")
    }
  }

  /// Prefers the on-device model and falls back to Gemini through Firebase AI Logic.
  private func textToCard(local: SystemLanguageModel) async {
    if case .available = local.availability {
      await run("Text to card", .onDevice) {
        try await LanguageModelSession(model: local).respond(to: "Technician note: \(Self.note)", generating: ServiceCard.self).content
      }
    } else {
      add("Text to card", .onDevice, nil, "skipped: \(local.availability)")
    }
    let gemini = FirebaseAI.firebaseAI(backend: .googleAI()).geminiLanguageModel(name: Self.cloudModel)
    await run("Text to card", .inCloud) {
      try await LanguageModelSession(model: gemini).respond(to: "Technician note: \(Self.note)", generating: ServiceCard.self).content
    }
  }

  private func photoReview(local: SystemLanguageModel) async {
    guard let url = Bundle.main.url(forResource: "case-07", withExtension: "png") else {
      add("Photo review", nil, nil, "demo photo missing from the bundle")
      return
    }
    guard case .available = local.availability, local.capabilities.contains(.vision) else {
      add("Photo review", .onDevice, nil, "skipped: \(local.availability), vision \(local.capabilities.contains(.vision))")
      return
    }
    await run("Photo review", .onDevice) {
      try await LanguageModelSession(model: local).respond(generating: PhotoReview.self) {
        "Review this service photo. List personal data and fill the card from the nameplate."
        Attachment(imageURL: url)
      }.content
    }
  }

  private func run<T: Codable>(_ step: String, _ source: Source, _ body: () async throws -> T) async {
    let start = Date()
    do {
      let value = try await body()
      let json = (try? JSONEncoder().encode(value)).flatMap { String(data: $0, encoding: .utf8) } ?? "\(value)"
      add(step, source, Int(Date().timeIntervalSince(start) * 1000), json)
    } catch {
      add(step, source, Int(Date().timeIntervalSince(start) * 1000), "error: \(error)")
    }
  }

  private func add(_ step: String, _ source: Source?, _ ms: Int?, _ detail: String) {
    let result = ProbeResult(step: step, source: source, ms: ms, detail: detail)
    results.append(result)
    print("PROBE", step, source?.rawValue ?? "-", ms.map { "\($0) ms" } ?? "-", detail)
  }
}
