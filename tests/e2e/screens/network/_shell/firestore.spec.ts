/**
 * The network rail counts come from Firestore listeners that the security rules must allow for the active role.
 * Run: `firebase emulators:exec --only auth,firestore --project carnet-c6be0 "npx playwright test screens/network/_shell/firestore.spec.ts"`.
 * Without the emulators the file is skipped; it never reaches the real project.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

import { buildWalkthroughRecords } from '../../../../../src/data/memory/seed/records';

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const LOOPBACK = new Set(['localhost', '127.0.0.1']);

test.skip(!(authHost && firestoreHost), 'Run inside `firebase emulators:exec --only auth,firestore`.');

async function device(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  await context.addInitScript(([auth, firestore]) => {
    // Debug mode keeps App Check from loading reCAPTCHA; the emulators ignore App Check.
    Object.assign(globalThis, {
      __FIREBASE_DEFAULTS__: { emulatorHosts: { auth, firestore } }, FIREBASE_APPCHECK_DEBUG_TOKEN: 'emulator-only',
    });
  }, [authHost!, firestoreHost!].map((host) => host.replace('127.0.0.1', 'localhost')));
  await context.route((url) => !LOOPBACK.has(url.hostname), (route) => route.abort());
  return context.newPage();
}

test('the sandbox owner sees rail counts read through the Firestore rules', async ({ browser }, info) => {
  test.setTimeout(120_000);
  // The start page seeds the sandbox from the same walkthrough records.
  const seed = buildWalkthroughRecords();
  const networkId = seed.networks![0].id;
  const cases = seed.cases!.length;
  const devices = seed.devices!.filter(d => d.networkId === networkId).length;
  const library = seed.docLibrary!.filter(d => d.networkId === networkId && d.status !== 'retired').length;

  const page = await device(browser);
  const errors: string[] = [];
  page.on('console', (m) => { if (/permission-denied|insufficient permissions/i.test(m.text())) errors.push(m.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open side-by-side demo' }).click();
  await expect(page).toHaveURL(/\?sandbox=[2-9A-Z]{12}(&case=[^#]+)?#\/network\/queue$/, { timeout: 60_000 });

  const menu = page.getByRole('navigation', { name: 'Service network', exact: true });
  const link = (section: string) => menu.locator('a[href="#/network/' + section + '"]');
  await expect(link('queue')).toHaveAccessibleName('Cases & claims ' + cases);
  await expect(link('devices')).toHaveAccessibleName('Devices ' + devices);
  await expect(link('library')).toHaveAccessibleName('Library ' + library);
  await expect(link('partners')).toHaveCount(0);
  await expect(link('parts')).toHaveCount(0);

  await link('devices').click();
  await expect(link('devices')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('HX-850');
  const path = info.outputPath('N04-administrator-firestore-1440.png');
  await page.screenshot({ path, animations: 'disabled' });
  await info.attach('N04-administrator-firestore-1440', { path, contentType: 'image/png' });
  expect(errors).toEqual([]);
});
