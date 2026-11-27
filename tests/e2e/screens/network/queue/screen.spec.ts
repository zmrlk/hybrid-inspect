import { expect, test, type Page } from '@playwright/test';
import pump from '../../../../../contracts/examples/case-3-industrial-pump-stop.json' with { type: 'json' };
import heat from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json' with { type: 'json' };

declare global {
  interface Window { queueChannel?: string }
}

const pumpId = pump.SharedCase[0].id;
const longName = 'Halvorn HX-1200 Mk II variable-speed industrial pump with dual mechanical seals';

async function enterQueue(page: Page) {
  // Use the memory adapter's public cross-tab transport to add cases to this sandbox only.
  await page.addInitScript(() => {
    const Channel = window.BroadcastChannel;
    window.BroadcastChannel = class extends Channel {
      constructor(name: string) {
        super(name);
        if (name.startsWith('redactbay-demo:')) window.queueChannel = name;
      }
    };
    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: undefined });
  });
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto('/');
  await page.getByRole('link', { name: 'Service network', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Case queue' })).toBeVisible();
}

async function putCases(page: Page, cases: unknown[]) {
  await page.evaluate(docs => {
    if (!window.queueChannel) throw new Error('No active memory sandbox');
    const peer = new BroadcastChannel(window.queueChannel);
    for (const doc of docs) peer.postMessage({ t: 'put', c: 'cases', doc });
    peer.close();
  }, cases);
}

for (const width of [1440, 390]) {
  test(`urgent STOP opens its case without a model at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await enterQueue(page);
    const stop = structuredClone(pump.SharedCase[0]);
    stop.payload.card.equipment = longName;
    await putCases(page, [stop]);
    await page.getByRole('button', { name: /^Incomplete\b/ }).click();
    await expect(page.getByRole('heading', { name: 'No matching cases' })).toBeVisible();
    await page.getByRole('button', { name: /^Urgent\b/ }).click();
    const row = page.getByRole('link', { name: new RegExp(longName) });
    await expect(row).toContainText('STOP · Urgent');
    await expect(page.getByText('AI summary unavailable', { exact: true })).toBeVisible();
    await expect(row).not.toContainText(/On device|Cloud/);
    await row.scrollIntoViewIfNeeded();
    await expect(row).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await info.attach(`queue-${width}.png`, { body: await page.screenshot({ path: info.outputPath(`queue-${width}.png`) }), contentType: 'image/png' });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(url => url.hash === '#/network/case' && url.searchParams.get('case') === stop.id);
    await expect(page.getByRole('heading', { name: 'Case', exact: true })).toBeVisible();
  });
}

test('long queues, missing evidence and empty searches keep network navigation available', async ({ page }) => {
  await enterQueue(page);
  const bulk = Array.from({ length: 36 }, (_, i) => {
    const c = structuredClone(heat.SharedCase[0]);
    c.id = `case_extra_${i}`;
    c.payload.card.equipment = longName;
    return c;
  });
  bulk[0].payload.card.symptom = '';
  await putCases(page, bulk);
  const list = page.getByRole('list', { name: 'Case queue' });
  await expect(list.getByRole('link')).toHaveCount(20);
  await page.getByRole('button', { name: 'Show more cases' }).click();
  await expect(list.getByRole('link')).toHaveCount(39);
  await page.getByRole('button', { name: /^Incomplete\b/ }).click();
  await expect(list.getByRole('link')).toHaveCount(1);
  await expect(list).toContainText('case_extra_0');
  await page.getByRole('button', { name: /^Complete\b/ }).click();
  await expect(list).not.toContainText('case_extra_0');
  await page.getByRole('button', { name: /^Suggested unjustified\b/ }).click();
  await expect(list.getByRole('link')).toHaveCount(1);
  await expect(list).toContainText(pumpId);
  await page.getByRole('searchbox').fill('no-such-device');
  await expect(page.getByRole('heading', { name: 'No matching cases' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(list.getByRole('link')).toHaveCount(20);
  await page.getByRole('searchbox').fill('no-such-device');
  await page.getByRole('link', { name: 'Devices', exact: true }).click();
  await expect(page).toHaveURL(/#\/network\/devices$/);
});
