import { initializeApp, type FirebaseOptions } from 'firebase/app';
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';

/**
 * Lets the on-device model run before a Firebase project exists: SDK 13.4.0 only checks
 * that these fields are non-empty, and ONLY_ON_DEVICE never contacts the network.
 */
export const PLACEHOLDER_CONFIG: FirebaseOptions = {
  apiKey: 'placeholder',
  authDomain: 'placeholder.firebaseapp.com',
  projectId: 'placeholder',
  appId: 'placeholder',
};

// Read each variable by its full name: aliasing `import.meta.env` makes Vite inline every
// VITE_* value into the bundle, including the App Check debug token.
const envConfig: FirebaseOptions = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isPlaceholderConfig = !Object.values(envConfig).every(Boolean);

export const firebaseApp = initializeApp(isPlaceholderConfig ? PLACEHOLDER_CONFIG : envConfig);

declare global {
  // Read by the App Check SDK when it initializes.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined;
}

// `import.meta.env.DEV` is false in production builds, so the bundler drops this branch and
// the debug token never ships to Hosting; the hostname check keeps it off LAN and tunnel URLs.
if (import.meta.env.DEV && location.hostname === 'localhost' && import.meta.env.VITE_APPCHECK_DEBUG_TOKEN) {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
}

// `VITE_APPCHECK_PROVIDER=debug` is set only by the end-to-end test runner. Debug mode takes its token from
// the App Check debug exchange, and the custom provider loads nothing, so no reCAPTCHA request leaves the page.
const testProvider = import.meta.env.VITE_APPCHECK_PROVIDER === 'debug';

let appCheck: AppCheck | null | undefined;

/**
 * Starts App Check on the first cloud call instead of at page load, so screens that stay on the device never
 * load the reCAPTCHA Enterprise script. Null when Firebase or the site key is not configured; cloud calls then
 * fail on the backend. Idempotent.
 */
export function startAppCheck(): AppCheck | null {
  if (appCheck !== undefined) return appCheck;
  if (isPlaceholderConfig || (!testProvider && !import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY)) return (appCheck = null);
  if (testProvider) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN ??= true;
    return (appCheck = initializeAppCheck(firebaseApp, {
      provider: new CustomProvider({ getToken: () => Promise.reject(new Error('Only the debug token is used in tests.')) }),
      isTokenAutoRefreshEnabled: false,
    }));
  }
  return (appCheck = initializeAppCheck(firebaseApp, {
    provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  }));
}

/** Call before any cloud request, so a missing config fails loudly instead of hitting a fake project. */
export function assertCloudConfigured(): void {
  if (isPlaceholderConfig) {
    throw new Error('Firebase is not configured: set VITE_FIREBASE_* in .env.local to use cloud AI.');
  }
  startAppCheck();
}
