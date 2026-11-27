import { expect, test, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function approve(page: Page, query = '') {
  await page.goto(`/?demo=fixture${query.replace('?', '&')}#/tech/legacy-intake`);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await page.getByRole('button', { name: 'Approve card' }).click();
  await page.getByRole('button', { name: 'Send and check warranty' }).click();
}

test('approved card resolves to a cited verdict with parts', async ({ page }) => {
  await approve(page);
  await expect(page.getByRole('heading', { name: 'Covered by warranty' })).toBeVisible();
  await expect(page.getByText('Seals and gaskets are covered')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open page 2' })).toHaveAttribute('href', '/demo/warranty-hx.pdf#page=2');
  await expect(page.getByText('HX-SEAL-07')).toBeVisible();
});

test('editing the card hides the warranty check until approved again', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await page.getByRole('button', { name: 'Approve card' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  await page.getByLabel('Equipment').fill('Changed');
  await expect(page.getByRole('button', { name: 'Send and check warranty' })).toHaveCount(0);
  await expect(page.getByText('Changed after approval. Approve again before sending.')).toBeVisible();
});

test('an edit made while the approval is running is not approved', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await page.getByRole('button', { name: 'Approve card' }).click();
  await page.getByLabel('Equipment').fill('Changed during approval');
  await expect(page.getByRole('button', { name: 'Approve card' })).toBeEnabled();
  await expect(page.getByText('Draft', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send and check warranty' })).toHaveCount(0);
});

test('worst-case verdict keeps every value visible', async ({ page }) => {
  await approve(page, '?verdict=worst');
  await expect(page.getByRole('heading', { name: 'Not enough evidence yet' })).toBeVisible();
  await expect(page.getByText('No clause of the warranty terms was cited')).toBeVisible();
  await expect(page.getByText('€12,345.50')).toBeVisible();
  await expect(page.getByText('Out of stock')).toBeVisible();
});

test('network error keeps the approved card and explains the failure', async ({ page }) => {
  await approve(page, '?verdict=error');
  await expect(page.getByRole('alert')).toContainText('Network request failed');
  await expect(page.getByRole('button', { name: 'Send and check warranty' })).toBeEnabled();
});
