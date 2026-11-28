import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

let server: ViteDevServer;
let pageUrl: string;

test.beforeAll(async () => {
  // The test page belongs to the dev server only; the preview server serves production assets.
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  pageUrl = new URL('src/lib/drafts/dev.html', server.resolvedUrls!.local[0]).href;
});

test.afterAll(async () => { await server?.close(); });

const NOTE = 'Pump rattles at start, owner phone +48 600 000 000';

/**
 * Stands in for the app-shell cache: responses seen online are replayed when the context goes offline,
 * and anything not seen before fails like a request without a connection.
 */
async function cacheShell(page: Page) {
  const cache = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();
  let offline = false;
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (offline) {
      const hit = cache.get(url);
      return hit ? route.fulfill(hit) : route.abort('internetdisconnected');
    }
    const response = await route.fetch();
    cache.set(url, { status: response.status(), headers: response.headers(), body: await response.body() });
    return route.fulfill({ response });
  });
  return { goOffline: async () => { offline = true; await page.context().setOffline(true); } };
}

async function open(page: Page, caseId: string) {
  await page.goto(`${pageUrl}?case=${caseId}`);
  await expect(page.locator('body[data-ready="true"]')).toBeAttached();
}

test('the technician gets the same note, photo and masks back after an offline reload', async ({ page }) => {
  const traffic: { url: string; body: Buffer | null }[] = [];
  page.on('request', (r) => traffic.push({ url: r.url(), body: r.postDataBuffer() }));
  const shell = await cacheShell(page);
  await open(page, 'case_a');

  await page.getByRole('button', { name: 'Take photo' }).click();
  await expect(page.getByAltText('Draft photo')).toBeVisible();
  await page.getByRole('button', { name: 'Add mask' }).click();
  await page.getByRole('button', { name: 'Add mask' }).click();
  await expect(page.getByText('Masks: 2')).toBeVisible();
  await page.getByLabel('Note').fill(NOTE);
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  const bytes = await page.getByAltText('Draft photo').getAttribute('data-bytes');

  await shell.goOffline();
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await page.reload();
  await expect(page.locator('body[data-ready="true"]')).toBeAttached();
  await expect(page.getByLabel('Note')).toHaveValue(NOTE);
  await expect(page.getByText('Masks: 2')).toBeVisible();
  await expect(page.getByAltText('Draft photo')).toHaveAttribute('data-bytes', bytes!);

  // The draft stays on the device: no request leaves the local test server and none carries the draft.
  const origin = new URL(pageUrl).origin;
  expect(traffic.length).toBeGreaterThan(0);
  for (const r of traffic) {
    expect(r.url.startsWith(origin) || r.url.startsWith('blob:') || r.url.startsWith('data:'), r.url).toBe(true);
    expect(r.body).toBeNull();
    expect(decodeURIComponent(r.url)).not.toContain('600 000');
  }
});

test('a second case does not see the photo or note of the first', async ({ page }) => {
  await open(page, 'case_a');
  await page.getByRole('button', { name: 'Take photo' }).click();
  await page.getByLabel('Note').fill(NOTE);
  await expect(page.getByRole('status')).toHaveText('Saved on this device');

  await open(page, 'case_b');
  await expect(page.getByAltText('Draft photo')).toBeHidden();
  await expect(page.getByLabel('Note')).toHaveValue('');
  await expect(page.getByText('Masks: 0')).toBeVisible();
});

test('editing the note or masks withdraws the approval of the previous version', async ({ page }) => {
  await open(page, 'case_a');
  await page.getByRole('button', { name: 'Take photo' }).click();
  await page.getByLabel('Note').fill('Fan noise');
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Add mask' }).click();
  await expect(page.getByText('Not approved')).toBeVisible();

  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  await page.getByLabel('Note').fill('Fan noise at start');
  await expect(page.getByText('Not approved')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Not approved')).toBeVisible();
});

test('a failed save is shown to the technician', async ({ page }) => {
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    };
  });
  await open(page, 'case_a');
  await page.getByLabel('Note').fill('Fan noise');
  await expect(page.getByRole('alert')).toHaveText('The draft could not be saved on this device.');
  await expect(page.getByRole('status')).toHaveText('');
});
