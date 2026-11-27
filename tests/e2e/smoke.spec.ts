import { expect, test, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function review(page: Page, note: string) {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await page.getByLabel('Technician note').fill(note);
  await page.getByRole('button', { name: 'Review on this device' }).click();
}

test('clean photo: card can be approved and an edit voids the approval', async ({ page }) => {
  await review(page, 'Compressor loses pressure');
  await expect(page.getByText('No personal data found')).toBeVisible();
  await expect(page.locator('[data-origin="demo_fixture"]')).toContainText('Demo fixture');
  await page.getByRole('button', { name: 'Approve card' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve card' })).toHaveCount(0);
  await page.getByLabel('Equipment').fill('HX-201 air compressor');
  await expect(page.getByText('Changed after approval')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve card' })).toBeEnabled();
});

test('personal data blocks approval', async ({ page }) => {
  await review(page, 'Badge visible #badge');
  await expect(page.getByText('Personal data in the photo', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve card' })).toBeDisabled();
});

test('blurry photo asks for a retake', async ({ page }) => {
  await review(page, 'Shaky shot #blurry');
  await expect(page.getByText('Photo is blurry')).toBeVisible();
  await page.getByRole('button', { name: 'Retake photo' }).click();
  await expect(page.getByText('Add a photo of the pump')).toBeVisible();
});

test('gateway error offers a retry', async ({ page }) => {
  await review(page, 'Fail #error');
  await expect(page.getByRole('alert')).toContainText('The review did not finish');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});
