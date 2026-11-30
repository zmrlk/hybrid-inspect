import type { Browser, Page } from '@playwright/test';

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const LOOPBACK = new Set(['localhost', '127.0.0.1']);

export const hasFirestoreEmulators = Boolean(authHost && firestoreHost);

export async function firestoreDevice(browser: Browser, width = 1440): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 900 } });
  await context.addInitScript(([auth, firestore]) => {
    // Debug mode keeps App Check from loading reCAPTCHA; the emulators ignore App Check.
    Object.assign(globalThis, {
      __FIREBASE_DEFAULTS__: { emulatorHosts: { auth, firestore } }, FIREBASE_APPCHECK_DEBUG_TOKEN: 'emulator-only',
    });
  }, [authHost!, firestoreHost!].map((host) => host.replace('127.0.0.1', 'localhost')));
  await context.route((url) => !LOOPBACK.has(url.hostname), (route) => route.abort());
  return context.newPage();
}
