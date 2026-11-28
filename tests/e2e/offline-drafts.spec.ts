import { expect, test, type Page } from '@playwright/test';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function approveClean(page: Page) {
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await page.getByLabel('Technician note').fill('Seal leaking');
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await page.getByLabel('Equipment').fill('Draft pump HX-450');
  await page.getByRole('button', { name: 'Approve card' }).click();
  await expect(page.getByText(/approved, version/)).toBeVisible();
}

test('an approved card saved as a draft survives a reload and is sent after resuming', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await approveClean(page);
  await page.getByRole('button', { name: 'Save as draft and send later' }).click();
  await expect(page.getByText('Saved on this device')).toBeVisible();

  const stored = await page.evaluate(() => new Promise<string[]>((resolve) => {
    const req = indexedDB.open('hybrid-inspect');
    req.onsuccess = () => {
      const get = req.result.transaction('drafts').objectStore('drafts').getAll();
      get.onsuccess = () => resolve(get.result.map((d: Record<string, unknown>) => Object.keys(d).sort().join(',')
        + '|' + Object.keys(d.card as object).sort().join(',') + '|' + (d.image as Blob).type));
    };
  }));
  expect(stored).toEqual(['card,createdAt,id,image,status|equipment,nextStep,serialNumber,severity,symptom,workDone|image/jpeg']);

  await page.reload();
  await expect(page.getByText('Draft pump HX-450')).toBeVisible();
  await expect(page.getByText('Waiting to send')).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await expect(page.getByLabel('Equipment')).toHaveValue('Draft pump HX-450');
  await page.getByRole('button', { name: 'Approve card' }).click();
  await page.getByRole('button', { name: 'Send and check warranty' }).click();
  await expect(page.getByRole('heading', { name: 'Covered by warranty' })).toBeVisible();
  await page.getByRole('button', { name: 'Start a new inspection' }).click();
  await expect(page.getByText('Sent', { exact: true })).toBeVisible();
});

test('the app opens offline after one visit', async ({ page, context }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'RedactBay' })).toBeVisible();
  await expect(page.getByLabel('Technician note')).toBeVisible();
  await page.getByRole('button', { name: 'Use demo photo case-03' }).click();
  await expect(page.getByRole('img', { name: 'Demo photo case-03' })).toBeVisible();
  await approveClean(page);
  await expect(page.getByText('You are offline')).toBeVisible();
  await context.setOffline(false);
});
