import FirebaseAppCheck
import FirebaseCore
import SwiftUI

@main
struct RedactBayApp: App {
  init() {
    #if DEBUG
      // The debug provider reads FIRAAppCheckDebugToken from the environment; it is never
      // compiled into Release builds.
      AppCheck.setAppCheckProviderFactory(AppCheckDebugProviderFactory())
    #endif
    FirebaseApp.configure()
  }

  var body: some Scene {
    WindowGroup { ProbeView() }
  }
}
