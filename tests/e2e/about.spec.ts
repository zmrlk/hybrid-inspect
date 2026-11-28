import { expect, test } from '@playwright/test';

test('How it works opens from the header and keeps the intake state', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await page.getByLabel('Technician note').fill('Seal leaking');
  await page.getByRole('link', { name: 'How it works' }).click();
  await expect(page.getByRole('heading', { name: 'How RedactBay works' })).toBeVisible();
  await expect(page.getByText('chrome://flags/#prompt-api-multimodal-input')).toBeVisible();
  await expect(page.getByText('With cloud review consent')).toBeVisible();
  await page.getByRole('link', { name: 'Back to the app' }).first().click();
  await expect(page.getByLabel('Technician note')).toHaveValue('Seal leaking');
});

test('missing model links to the explainer', async ({ page }) => {
  await page.goto('/?demo=fixture&model=unavailable#/tech/legacy-intake');
  await page.getByRole('link', { name: 'What you are missing' }).click();
  await expect(page.getByRole('heading', { name: 'For judges' })).toBeVisible();
});
