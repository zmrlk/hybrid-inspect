import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

test('a manually registered washer survives reload and starts its own fault case', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(globalThis, 'LanguageModel'));
  await page.goto('/#/tech/customers');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Add customer').click();
  await page.getByLabel('Customer name').fill('Washer fixture');
  await button('Save customer').click();
  await button('Add device').click();
  await page.getByRole('radio', { name: /WV-7/ }).click();
  await expect(page.getByText('Velqorvex WV-7', { exact: true })).toBeVisible();
  await button('Save device').click();
  await expect(page.getByRole('button', { name: /WV-7/ })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /Washer fixture/ }).click();
  await page.getByRole('button', { name: /WV-7/ }).click();
  const serial = page.getByLabel('Serial number (optional)');
  await serial.fill('WV7-OCR-ERROR');
  await expect(page.getByText(/This number does not match the model/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save device' })).toBeDisabled();
  await serial.fill('WV7-25-04417');
  await button('Save device').click();
  await expect(page.getByRole('button', { name: /WV7-25-04417/ })).toBeVisible();
  await page.getByRole('link', { name: 'Capture', exact: true }).click();
  await button('Choose customer device').click();
  await page.getByRole('button', { name: /Washer fixture.*WV7-25-04417/ }).click();
  await page.locator('input[type=file]').first().setInputFiles('public/demo/washer/images/wv-01.png');
  await page.getByRole('link', { name: 'Fill card manually' }).click();
  await expect(page.getByText('WV-7 · WV7-25-04417', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: /empty the drum/i }).check();
  await expect(page.getByText(/E21: empty the drum/)).toBeVisible();
  // A local device cannot be assigned to one of the demo technician's unrelated network visits.
  await page.evaluate(() => { location.hash = '#/tech/approve'; });
  await expect(page.getByText(/Sending to the network requires a visit assigned to this device/)).toBeVisible();
  await expect(page.locator('section.visits')).toHaveCount(0);
});
