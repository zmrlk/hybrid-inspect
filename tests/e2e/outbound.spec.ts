import { expect, test } from '@playwright/test';

test('personal data: mask, re-check on device, then see exactly what will be sent', async ({ page }) => {
  await page.goto('/?demo=fixture');
  await page.getByRole('button', { name: 'Use demo photo case-07' }).click();
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await expect(page.getByText('Personal data in the photo', { exact: true })).toBeVisible();
  await expect(page.locator('[data-origin="demo_fixture"]')).toContainText('0 bytes sent');

  await page.getByRole('button', { name: 'Mask personal data' }).click();
  const surface = page.getByRole('group', { name: 'Image masking surface' });
  await expect(surface.locator('svg')).toBeAttached();
  const box = (await surface.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.1);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.5, { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Apply mask' }).click();

  await expect(page.getByText('No personal data found')).toBeVisible();
  await expect(page.getByText('Re-check after masking')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What will be sent' })).toBeVisible();
  await expect(page.getByText('not approved yet')).toBeVisible();
  await page.getByRole('button', { name: 'Approve card' }).click();
  await expect(page.getByText(/approved, version [0-9a-f]{16}/)).toBeVisible();
  await expect(page.getByText('Stays on this device')).toBeVisible();
  await page.getByRole('button', { name: 'Send and check warranty' }).click();
  await expect(page.getByText('Warranty check')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Service card' })).toBeVisible();
  await expect(page.getByText('Work done')).toBeVisible();
  await expect(page.locator('[data-origin="demo_fixture"]').last()).toContainText('0 bytes sent');
});
