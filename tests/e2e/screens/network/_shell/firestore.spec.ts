/**
 * The network rail counts come from Firestore listeners that the security rules must allow for the active role.
 * Run: `firebase emulators:exec --only auth,firestore --project carnet-c6be0 "npx playwright test screens/network/_shell/firestore.spec.ts"`.
 * Without the emulators the file is skipped; it never reaches the real project.
 */
import { expect, test } from '@playwright/test';

import { firestoreDevice, hasFirestoreEmulators } from '../../../firestoreDevice';
import { walkthroughRecords } from './walkthrough';

test.skip(!hasFirestoreEmulators, 'Run inside `firebase emulators:exec --only auth,firestore`.');

test('the sandbox owner sees rail counts read through the Firestore rules', async ({ browser }, info) => {
  test.setTimeout(120_000);
  // The start page seeds the sandbox from the same walkthrough records.
  const seed = await walkthroughRecords();
  const networkId = seed.networks![0].id;
  const cases = seed.cases!.length;
  const devices = seed.devices!.filter(d => d.networkId === networkId).length;
  const library = seed.docLibrary!.filter(d => d.networkId === networkId && d.status === 'verified').length;

  const page = await firestoreDevice(browser);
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
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const path = info.outputPath('N04-administrator-firestore-1440.png');
  await page.screenshot({ path, animations: 'disabled' });
  await info.attach('N04-administrator-firestore-1440', { path, contentType: 'image/png' });
  expect(errors).toEqual([]);
});
