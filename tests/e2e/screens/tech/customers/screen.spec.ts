import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('reopening the directory offline keeps namesakes and their devices separate', async ({ page, context }) => {
  await page.goto('/#/tech/today');
  const font = new URL('/fonts/allo/AlloVariable.woff2', page.url()).href;
  const requests: string[] = [];
  await context.route(/^https?:/, (route) => {
    const request = route.request();
    if (request.method() === 'GET' && request.resourceType() === 'font' && request.url() === font) {
      return route.continue();
    }
    requests.push(request.url());
    return route.abort();
  });
  await page.getByRole('link', { name: 'Customers' }).click();
  const search = page.getByRole('searchbox', { name: 'Find a customer or device' });
  await search.fill('Merevale');
  await page.getByRole('button', { name: /Arden Merevale/ }).click();
  await expect(page.getByText('AW9-25-1182')).toBeVisible();
  await expect(page.getByText('Warranty until 2028-03-31')).toBeVisible();
  await expect(page.getByText('Heat pump repaired on site.')).toBeVisible();
  await page.getByRole('link', { name: 'Today' }).click();
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Customers' }).click();
  await search.fill('AW9-25-2210');
  await expect(page.getByRole('button', { name: /Arden Merevale/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Ellis Merevale/ }).click();
  await expect(page.getByText('ellis@example.invalid')).toBeVisible();
  await expect(page.getByText('AW9-25-2210')).toBeVisible();
  await expect(page.getByText('No visits recorded.')).toBeVisible();
  expect(requests).toEqual([]);
});

for (const width of [390, 1440]) {
  test(`retry local storage and open a long customer address at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      let first = true;
      IDBFactory.prototype.open = function (name, version) {
        if (name === 'redactbay-customer-files' && first) {
          first = false;
          throw new DOMException('Storage unavailable', 'SecurityError');
        }
        return open.call(this, name, version);
      };
    });
    await page.goto('/#/tech/customers');
    await expect(page.getByRole('alert')).toContainText('Local customer files could not be opened.');
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('storage-error.png') });
    await retry.click();
    await expect(page.getByRole('button', { name: /Arden Merevale/ })).toBeVisible();
    await page.getByRole('button', { name: /Ellis Merevale/ }).click();
    await expect(page.getByText('20 Example Lane, Building Four, North Service Entrance, Sampleton')).toBeVisible();
    await expect(page.getByRole('button', { name: 'All customers' })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('customer.png') });
  });
}
