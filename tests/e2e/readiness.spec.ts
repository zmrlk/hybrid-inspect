import { expect, test, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function addPhoto(page: Page, model: string) {
  await page.goto(`/?demo=fixture&model=${model}#/tech/legacy-intake`);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await page.getByLabel('Technician note').fill('Seal leaking after warm-up');
}

test('without the local model the cloud review waits for consent', async ({ page }) => {
  await addPhoto(page, 'unavailable');
  await expect(page.getByText('On-device model not available in this browser')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review on this device' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Review in the cloud' }).click();
  await expect(page.getByText('leaves this device')).toBeVisible();
  await expect(page.getByText('This browser cannot run the on-device model')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Review in the cloud' }).click();
  await page.getByRole('button', { name: 'Send photo to the cloud' }).click();
  await expect(page.getByText('Service card')).toBeVisible();
  await expect(page.getByText('Already in the cloud:')).toBeVisible();
  await expect(page.getByText('Stays on this device:')).toHaveCount(0);
});

test('manual card works without any model', async ({ page }) => {
  await addPhoto(page, 'unavailable');
  await page.getByRole('button', { name: 'Fill in the card manually' }).click();
  await expect(page.locator('[data-origin="manual"]')).toContainText('Manual');
  await expect(page.getByLabel('Symptom')).toHaveValue('Seal leaking after warm-up');
  await page.getByLabel('Equipment').fill('Pump HX-450');
  await page.getByRole('button', { name: 'Approve card' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve card' })).toHaveCount(0);
  await expect(page.getByText('Manual cards stay on this device')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send and check warranty' })).toHaveCount(0);
});

test('downloadable model can be prepared from a click', async ({ page }) => {
  await addPhoto(page, 'downloadable');
  await page.getByRole('button', { name: 'Download on-device model' }).click();
  await expect(page.getByText('On-device model ready')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review on this device' })).toBeEnabled();
});

test('a model that is only not downloaded yet is not described as impossible', async ({ page }) => {
  await addPhoto(page, 'downloadable');
  await expect(page.getByText('On-device model not downloaded yet')).toBeVisible();
  await page.getByRole('button', { name: 'Review in the cloud' }).click();
  await expect(page.getByText('The on-device model is not ready in this browser yet.')).toBeVisible();
  await expect(page.getByText('This browser cannot run')).toHaveCount(0);
  await expect(page.getByText('leaves this device')).toBeVisible();
});
