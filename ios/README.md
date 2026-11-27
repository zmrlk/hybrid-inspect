# RedactBay for iOS: feasibility probe

SwiftUI app with one target for iOS 27 and macOS 27. It checks three things on a device and prints each
result with the model that produced it:

1. `SystemLanguageModel.default`: availability and `capabilities.contains(.vision)`.
2. Card JSON from a technician note: on the device with the Apple model, and in the cloud with Gemini
   through Firebase AI Logic (`geminiLanguageModel(name:)`) and App Check.
3. Photo review on the device: `Attachment(imageURL:)` with structured output.

## Where the source badge comes from

On the web, `firebase` returns `inferenceSource` with every hybrid response. Firebase AI Logic for Apple
platforms removed its hybrid API in 13.0.0 (`FirebaseAI/CHANGELOG.md`: "Removed
`GenerativeModelSession`, `SystemLanguageModel`, `HybridModel` … use `GeminiLanguageModel` via
`ai.geminiLanguageModel(name:)` directly with Apple's native Foundation Models framework"). This app
therefore uses one Apple API, `LanguageModelSession`, with two models. The code chooses the model by a
fixed rule (the raw photo is reviewed only on the device; the cloud gets only the approved payload) and
records the model that actually answered as `on_device` or `in_cloud`.

## Run

```sh
firebase apps:sdkconfig IOS <ios-app-id> --project <project-id> -o ios/Config/GoogleService-Info.plist
xcodebuild -project ios/RedactBay.xcodeproj -scheme RedactBay -destination 'platform=macOS' -derivedDataPath build build
FIRAAppCheckDebugToken=<registered debug token> build/Build/Products/Debug/RedactBay.app/Contents/MacOS/RedactBay -autorun -exit
```

The debug token must be registered for the iOS app in Firebase App Check. Debug builds only; Release builds
never use the debug provider. See `Config/README.md`.

## Known limits

- The Apple model needs Apple Intelligence turned on and the model downloaded; until then it reports
  `modelNotReady` and the on-device steps are skipped.
- On macOS an ad hoc signed build cannot use the keychain, so anonymous sign-in fails there; it needs a
  signed build with a development team.
