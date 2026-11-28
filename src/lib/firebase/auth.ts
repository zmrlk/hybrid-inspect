import { getAuth, signInAnonymously, type User } from 'firebase/auth';
import { firebaseApp, isPlaceholderConfig, startAppCheck } from './app';

/** Anonymous sign-in needs the provider enabled in the Firebase console, so it stays off until `VITE_ENABLE_ANON_AUTH=true`. */
export const authEnabled = !isPlaceholderConfig && import.meta.env.VITE_ENABLE_ANON_AUTH === 'true';

/**
 * Returns the current user, signing in anonymously on first use.
 * Resolves to null when auth is disabled; rejects when Firebase refuses the sign-in.
 */
export async function ensureSignedIn(): Promise<User | null> {
  if (!authEnabled) return null;
  startAppCheck();
  const auth = getAuth(firebaseApp);
  await auth.authStateReady();
  return auth.currentUser ?? (await signInAnonymously(auth)).user;
}
