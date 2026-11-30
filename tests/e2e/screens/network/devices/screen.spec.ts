import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const ENTRY = 'tests/e2e/screens/network/devices/sandbox-entry.ts';
let server: ViteDevServer;
let base: string;

test.beforeAll(async ({}, workerInfo) => {
  server = await createServer({
    cacheDir: workerInfo.project.outputDir + '/devices-vite-cache-' + workerInfo.workerIndex,
    optimizeDeps: { entries: [ENTRY] },
    server: { host: '127.0.0.1', port: 0, strictPort: true, hmr: false },
    plugins: [{ name: 'devices-entry', transformIndexHtml: { order: 'pre', handler: html => html.replace('/src/main.ts', '/' + ENTRY) } }],
  });
  await server.listen();
  base = server.resolvedUrls!.local[0];
});

test.afterAll(async () => { await server?.close(); });

const history = (page: Page) => page.getByRole('list', { name: 'Service history' }).getByRole('listitem');

for (const width of [1440, 390]) {
  test(`device record shows two partners newest first and opens the source case at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + '?case=C-2291#/network/case');
    await page.getByRole('link', { name: 'Device history →' }).click();
    await expect(page).toHaveURL(/#\/network\/devices\?from=case$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Halvorn Industrial Pumps HX-850');
    await expect(history(page)).toHaveCount(3);
    await expect(history(page).nth(0)).toContainText(/\d{2} \w{3} \d{4} · Rivera Service/);
    await expect(history(page).nth(0)).toContainText('STOP');
    await expect(history(page).nth(1)).toContainText('02 Sep 2026 · BL Espresso Care');
    await expect(history(page).nth(2)).toContainText('02 Feb 2026 · Commissioned');
    await expect(page.getByText('Foreign network visit')).toHaveCount(0);
    await expect(page.getByText('HX850-26-0186').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'New work order' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`device-${width}.png`), fullPage: true });

    await history(page).nth(0).getByRole('link', { name: 'C-2291 →' }).click();
    await expect(page).toHaveURL(/[?&]case=C-2291#\/network\/case$/);
  });

  test(`search finds only this network's device and reports a missing one at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(base + '?case=missing_case#/network/devices');
    const search = page.getByRole('textbox', { name: 'Search serial number' });
    await search.fill('NO-SUCH-SERIAL-0000-0000-LONG');
    await expect(page.getByRole('status').filter({ hasText: 'No device with this serial number' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`search-empty-${width}.png`), fullPage: true });
    await search.fill('hx850-26-0186');
    const found = page.getByRole('list', { name: 'Devices found' }).getByRole('listitem');
    await expect(found).toHaveCount(1);
    await found.first().click();
    await expect(history(page)).toHaveCount(3);
  });
}

test('a device never serviced has an empty history', async ({ page }) => {
  await page.goto(base + '?case=missing_case#/network/devices');
  await page.getByRole('textbox', { name: 'Search serial number' }).fill('AW9-26-0003');
  await page.getByRole('list', { name: 'Devices found' }).getByRole('listitem').first().click();
  await expect(page.getByText('No service history')).toBeVisible();
  await expect(page.getByText('Service history (0 visits)')).toBeVisible();
});
