import { initializeApp, type FirebaseOptions } from 'firebase/app';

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

const env = import.meta.env;

const envConfig: FirebaseOptions = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

export const isPlaceholderConfig = !Object.values(envConfig).every(Boolean);

export const firebaseApp = initializeApp(isPlaceholderConfig ? PLACEHOLDER_CONFIG : envConfig);

/** Call before any cloud request, so a missing config fails loudly instead of hitting a fake project. */
export function assertCloudConfigured(): void {
  if (isPlaceholderConfig) {
    throw new Error('Firebase is not configured: set VITE_FIREBASE_* in .env.local to use cloud AI.');
  }
}
