import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';

async function openSupport(page: Page, caseId: string) {
  await page.goto('/?case=' + encodeURIComponent(caseId) + '#/network/case');
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
  await page.getByRole('radio', { name: /Technical support/ }).check();
  await page.locator('summary').filter({ hasText: 'Role:' }).click();
}

test('only the approved support reply reaches the technician on the same case', async ({ page, context }) => {
  // Serve the existing technician probe on the same origin as the built network screen.
  const probe = 'tests/e2e/integration/two-roles/probe';
  const bundle = await build({ configFile: false, logLevel: 'silent', build: {
    write: false, lib: { entry: probe + '.ts', name: 'TechnicianProbe', formats: ['iife'] },
  } });
  const output = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!('output' in output) || output.output[0].type !== 'chunk') throw new Error('Technician probe build failed.');
  const script = output.output[0].code;
  const tech = await context.newPage();
  await tech.route('**/probe.ts', r => r.fulfill({ contentType: 'text/javascript', body: script }));
  await tech.route('**/probe.html?*', r => r.fulfill({ contentType: 'text/html', body: readFileSync(probe + '.html') }));
  await tech.goto('/probe.html?demo=local&role=technician');
  await tech.getByRole('button', { name: 'Create case' }).click();
  await expect(tech.locator('#case-id')).toHaveText(/^case_probe_/);
  await openSupport(page, await tech.locator('#case-id').innerText());
  await expect(page.getByText('No shared photo available.')).toBeVisible();
  await page.getByRole('button', { name: 'Write reply' }).click();
  const input = page.getByRole('textbox', { name: 'Reply to technician' });
  await input.fill('Discard this reply.');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(tech.getByRole('listitem')).toHaveCount(0);
  await page.getByRole('button', { name: 'Write reply' }).click();
  await expect(input).toHaveValue('');
  await input.fill('Please confirm the device model.');
  await page.getByRole('button', { name: 'Approve and send' }).click();
  await expect(tech.getByRole('listitem')).toHaveText(['Please confirm the device model.']);
  await expect(page.getByRole('status')).toHaveText('Reply sent.');
});

test('an unavailable case has no conversation or reply controls', async ({ page }) => {
  await openSupport(page, 'missing_case');
  await expect(page.getByRole('heading', { name: 'Case unavailable' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Conversation' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Write reply' })).toHaveCount(0);
});
