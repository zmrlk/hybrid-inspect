# Local configuration

`GoogleService-Info.plist` is not in git. Download it for the iOS app registered in Firebase:

```sh
firebase apps:sdkconfig IOS <ios-app-id> --project <project-id> -o ios/Config/GoogleService-Info.plist
```

Debug builds use the App Check debug provider. Register a debug token for the iOS app in the
Firebase console (App Check → Apps → Manage debug tokens) and pass it at launch as the
`FIRAAppCheckDebugToken` environment variable. Release builds never use the debug provider.
