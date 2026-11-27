import { expect, test, type Page } from '@playwright/test';
import type { Visit, WorkOrder, Device } from '../../../../../src/domain';
import seed from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json' with { type: 'json' };

test.use({ timezoneId: 'Europe/Warsaw' });
const longModel = 'Aurel AW-9 Variable-Speed Heat Pump with Extended Outdoor Heat Exchanger';
const day = '2026-11-30';
const visit = seed.Visit[0] as Visit;
const order = seed.WorkOrder[0] as WorkOrder;
const device = seed.Device[0] as Device;

async function openToday(page: Page, date = day) {
  await page.clock.setFixedTime(new Date(date + 'T06:00:00Z'));
  await page.goto('/?case=previous_case#/tech/today');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
}

async function capture(page: Page, name: string) {
  const file = test.info().outputPath(name + '.png');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: file, animations: 'disabled' });
  await test.info().attach(name, { path: file, contentType: 'image/png' });
}

// A second tab's repository changes travel on this channel in the local sandbox.
async function addVisits(page: Page) {
  const rows = [
    { c: 'devices', doc: { ...device, id: 'dev_long', model: longModel } },
    { c: 'workOrders', doc: { ...order, id: 'wo_long', deviceId: 'dev_long', reportedSymptom: 'Pressure falls during the overnight heating cycle' } },
    { c: 'visits', doc: { ...visit, id: 'early', workOrderId: 'wo_long', plannedStart: day + 'T06:00:00Z', status: 'on_site', caseIds: ['old_case', 'current_case'] } },
    { c: 'visits', doc: { ...visit, id: 'other', technicianId: 'tech_02', plannedStart: day + 'T05:00:00Z' } },
    { c: 'visits', doc: { ...visit, id: 'next_day', plannedStart: day + 'T23:30:00Z' } },
  ];
  await page.evaluate(async (rows) => {
    const peer = new BroadcastChannel('redactbay-demo:local');
    const adopted = new Promise<void>((resolve) => {
      peer.onmessage = ({ data }) => { if (data.t === 'state') resolve(); };
    });
    for (const { c, doc } of rows) peer.postMessage({ t: 'put', c, doc });
    peer.postMessage({ t: 'hello' });
    await adopted;
    peer.close();
  }, rows);
}

for (const width of [390, 1440]) {
  test('assigned visits, long model and Maps at ' + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openToday(page);
    await expect(page.getByText('Annual service due')).toBeVisible();
    const sync = page.locator('dt:has-text("Last local sync") + dd');
    await expect(page.getByRole('complementary').getByText('0', { exact: true })).toBeVisible();
    await expect(sync).toHaveText('Unconfirmed');
    await addVisits(page);
    await expect(sync).toHaveText(/30 Nov.*07:00/);
    await page.clock.setFixedTime(new Date(day + 'T06:04:00Z'));
    await page.getByRole('button', { name: 'Refresh schedule' }).click();
    await expect(page.getByText('07:04', { exact: true })).toBeVisible();
    await expect(sync).toHaveText(/30 Nov.*07:00/);
    const rows = page.getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText(longModel);
    await expect(rows.first()).toContainText('On site');
    await expect(rows.locator('time')).toHaveText(['07:00', '09:00']);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('button', { name: 'New case' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await capture(page, 'today-' + width);

    const maps = rows.last().getByRole('link', { name: /^Open in Maps/ });
    await context.route('https://www.google.com/maps/**', (route) => route.fulfill({ body: '' }));
    const opened = page.waitForEvent('popup');
    await maps.click();
    const map = await opened;
    await map.waitForLoadState();
    expect(new URL(map.url()).searchParams.get('query')).toBe('20 Example Lane, 00-001, Sampleton');
    await map.close();

    await rows.first().getByRole('button', { name: 'Open visit' }).click();
    await expect(page).toHaveURL(/\?case=current_case#\/tech\/case$/);
  });

  test('unavailable draft storage keeps the schedule usable at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', {
        get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
      });
    });
    await openToday(page);
    await addVisits(page);
    await page.getByRole('button', { name: 'Refresh schedule' }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByText(longModel)).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Pending case count unavailable')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Open visit' }).first()).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'New case' })).toBeInViewport({ ratio: 1 });
    await capture(page, 'storage-error-' + width);
  });

  test('empty offline day keeps New case at ' + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openToday(page, '2026-12-06');
    await expect(page.getByText('No visits scheduled today')).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText("You're offline")).toBeVisible();
    const newCase = page.getByRole('button', { name: 'New case' });
    await expect(newCase).toBeInViewport({ ratio: 1 });
    await capture(page, 'offline-' + width);
    await newCase.click();
    await expect(page).toHaveURL(/\?case=[\da-f-]{36}#\/tech\/capture$/);
  });
}

test('planned visit without a case opens by visit id', async ({ page }) => {
  await openToday(page);
  await page.getByRole('button', { name: 'Open visit' }).click();
  await expect(page).toHaveURL(/\?case=visit_0010#\/tech\/case$/);
});
