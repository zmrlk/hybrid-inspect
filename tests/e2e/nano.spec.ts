import { expect, test } from '@playwright/test';

const GEMINI_HOSTS = /generativelanguage|firebasevertexai|aiplatform|firebaseml/;

test('probe page without an on-device model reports it and never calls the cloud', async ({ page }) => {
  const cloudCalls: string[] = [];
  page.on('request', (r) => {
    if (GEMINI_HOSTS.test(r.url())) cloudCalls.push(r.url());
  });
  await page.addInitScript(() => delete (globalThis as { LanguageModel?: unknown }).LanguageModel);
  await page.goto('/src/dev/nano.html');
  await expect(page.locator('#api')).toHaveText('missing');
  await expect(page.locator('#availability')).toHaveText('unavailable');
  await page.getByRole('button', { name: 'Run image probe' }).click();
  await page.locator('#result:is([data-state="ok"], [data-state="error"])').waitFor({ state: 'attached' });
  await expect(page.locator('#result')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('#result')).toContainText('OnDeviceUnavailableError');
  expect(cloudCalls).toEqual([]);
});
