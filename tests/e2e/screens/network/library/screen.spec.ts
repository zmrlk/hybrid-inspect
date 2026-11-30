import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';

// The probe tab is fulfilled by a route; a service worker would answer it with the app shell instead.
test.use({ serviceWorkers: 'block' });

const probe = 'tests/e2e/screens/network/library/probe';

async function asRole(page: Page, role: RegExp) {
  await page.goto('/#/network/library');
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
  await page.getByRole('radio', { name: role }).check();
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
}

async function openProbe(page: Page) {
  const bundle = await build({ configFile: false, logLevel: 'silent', build: {
    write: false, lib: { entry: probe + '.ts', name: 'LibraryProbe', formats: ['iife'] },
  } });
  const output = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!('output' in output) || output.output[0].type !== 'chunk') throw new Error('Library probe build failed.');
  const script = output.output[0].code;
  await page.route('**/probe.ts', r => r.fulfill({ contentType: 'text/javascript', body: script }));
  await page.route('**/probe.html?*', r => r.fulfill({ contentType: 'text/html', body: readFileSync(probe + '.html') }));
  await page.goto('/probe.html?sandbox=local');
  return page.getByRole('list', { name: 'Field catalogue' }).getByRole('listitem');
}

test('only the approved, cited draft reaches the field catalogue', async ({ page, context }) => {
  await asRole(page, /Knowledge engineer/);
  const tech = await context.newPage();
  const catalogue = await openProbe(tech);
  const approved = ['FA-104', 'FA-208', 'FA-201', 'FA-202', 'FA-203', 'FA-204', 'FA-205', 'FA-206'];
  await expect(catalogue).toHaveText(approved);
  await tech.getByRole('button', { name: 'Add drafts' }).click();

  await expect(page.getByRole('button', { name: 'Approve FA-109' })).toBeEnabled();
  await page.getByRole('button', { name: /^FA-311 · / }).click();
  await expect(page.getByRole('alert')).toContainText('is not a verified library document');
  await expect(page.getByRole('button', { name: 'Approve FA-311' })).toHaveCount(0);

  await page.getByRole('button', { name: /^FA-109 · / }).click();
  await page.getByRole('button', { name: 'Approve FA-109' }).click();
  await expect(catalogue).toHaveText([...approved, 'FA-109']);

  await page.getByRole('button', { name: 'Withdraw FA-109' }).click();
  await expect(catalogue).toHaveText(approved);
  await expect(page.getByRole('button', { name: /^Approve / })).toHaveCount(0);
});

test('the engineer verifies a proposed document; technical support cannot publish', async ({ page }) => {
  await asRole(page, /Knowledge engineer/);
  const proposed = page.getByRole('button', { name: /^Bulletin 07/ });
  await expect(proposed).toContainText('Review');
  await page.getByRole('button', { name: /^Verify Bulletin 07/ }).click();
  await expect(proposed).toContainText('Verified');

  await asRole(page, /Technical support/);
  await expect(page.getByRole('heading', { name: 'Library' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Approve|Verify|Withdraw) / })).toHaveCount(0);
});
