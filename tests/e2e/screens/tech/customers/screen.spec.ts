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
    // Today's visit thumbnails are static demo files, not directory traffic.
    if (request.method() === 'GET' && request.resourceType() === 'image' && new URL(request.url()).pathname.startsWith('/demo/')) {
      return route.abort();
    }
    requests.push(request.url());
    return route.abort();
  });
  await page.getByRole('link', { name: 'Customers' }).click();
  const search = page.getByRole('searchbox', { name: 'Search customers' });
  await search.fill('Halden');
  await page.getByRole('button', { name: /Mira Halden/ }).click();
  await expect(page.getByText('AW9-25-1182')).toBeVisible();
  await expect(page.getByText('Warranty until 2029-03-14')).toBeVisible();
  await expect(page.getByText('Heat pump repaired on site.')).toBeVisible();
  await page.getByRole('link', { name: 'Today' }).click();
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Customers' }).click();
  await search.fill('Unreadable');
  await expect(page.getByRole('button', { name: /Mira Halden/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Ola Halden/ }).click();
  await expect(page.getByText('ola@example.invalid')).toBeVisible();
  await expect(page.getByText('HX-1200 Mk II')).toBeVisible();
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
    await expect(page.getByRole('button', { name: /Mira Halden/ })).toBeVisible();
    await page.getByRole('button', { name: /Ola Halden/ }).click();
    await expect(page.getByText('20 Example Lane, Building Four, North Service Entrance, Sampleton')).toBeVisible();
    await expect(page.getByRole('button', { name: 'All customers' })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('customer.png') });
  });
}

for (const width of [390, 1440]) {
  test(`the list resumes the active case and keeps the new case action in view at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/?case=C-2284#/tech/customers');
    await expect(page.getByRole('link', { name: /Active · C-2284 · AW-9/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Sampleton Plant 4/ })).toContainText('HX850-26-0186');
    await expect(page.getByRole('button', { name: 'New case' })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: info.outputPath('list.png') });
    await page.getByRole('button', { name: 'New case' }).click();
    await expect(page).toHaveURL(/#\/tech\/capture$/);
    expect(new URL(page.url()).searchParams.get('case')).not.toBe('C-2284');
  });
}
