import { expect, test, type Page } from '@playwright/test';
import type { Technician } from '../../../../../src/domain';
import seed from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json' with { type: 'json' };

test.use({ timezoneId: 'Europe/Warsaw' });
const base = seed.Technician[0] as Technician;
const longName = 'Maximiliana Konstantinopolita\u0144ska-Wierzbi\u0119ta';

// The browser decides the real Gemini Nano status; each test pins the one it checks.
async function openProfile(page: Page, width: number, model: string | null) {
  await page.addInitScript((status) => {
    if (status === null) Object.defineProperty(window, 'LanguageModel', { value: undefined });
    else Object.defineProperty(window, 'LanguageModel', { value: { availability: async () => status } });
  }, model);
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.clock.setFixedTime(new Date('2026-11-28T10:00:00Z'));
  await page.goto('/#/tech/profile');
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeAttached();
}

// A second tab's repository changes travel on this channel in the local sandbox.
async function publish(page: Page, rows: ({ t: 'put'; c: string; doc: unknown } | { t: 'remove'; c: string; key: string })[]) {
  await page.evaluate(async (rows) => {
    const peer = new BroadcastChannel('redactbay-demo:local');
    const adopted = new Promise<void>((resolve) => {
      peer.onmessage = ({ data }) => { if (data.t === 'state') resolve(); };
    });
    for (const row of rows) peer.postMessage(row);
    peer.postMessage({ t: 'hello' });
    await adopted;
    peer.close();
  }, rows);
}

async function capture(page: Page, name: string) {
  const file = test.info().outputPath(name + '.png');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: file, animations: 'disabled', fullPage: true });
  await test.info().attach(name, { path: file, contentType: 'image/png' });
}

const card = (page: Page, name: string) => page.getByRole('region', { name });
const fitsWidth = async (page: Page, width: number) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

for (const width of [390, 1440]) {
  test('owner sees permits, van stock, the device and pairing at ' + width, async ({ page }) => {
    await openProfile(page, width, 'available');
    await expect(page.getByRole('heading', { name: 'Sam Rivera' })).toBeVisible();
    await expect(page.getByText('Rivera Service')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Role', exact: true })).toHaveCount(1);
    await expect(page.locator('summary').filter({ hasText: 'Role:' })).toHaveCount(0);

    const certificates = card(page, 'Certificates');
    await expect(certificates.getByRole('listitem').filter({ hasText: 'SEP E' })).toContainText('2030');
    await expect(certificates.getByRole('listitem').filter({ hasText: 'F-gas' })).toContainText('UDT-FG-4419');
    await expect(certificates.getByRole('listitem').filter({ hasText: 'F-gas' })).toContainText('14 d left');
    await expect(certificates.getByRole('listitem').filter({ hasText: 'Tavmelby heat pump · Service' })).toContainText('2027');

    const van = card(page, 'Van stock').getByRole('listitem');
    await expect(van.filter({ hasText: 'AW9-HC-01' })).toContainText('1');
    await expect(van.filter({ hasText: 'BRV-GSK-58' })).toContainText('2');
    await expect(van.filter({ hasText: 'HX-SEAL-1200' })).toContainText('0');

    const device = card(page, 'This device');
    await expect(device.getByRole('listitem').filter({ hasText: 'Gemini Nano' })).toContainText('Available');
    await expect(device.getByRole('listitem').filter({ hasText: 'Offline drafts' })).toContainText('0');

    const pair = page.getByRole('button', { name: 'Pair laptop' });
    await expect(pair).toBeInViewport({ ratio: 1 });
    await fitsWidth(page, width);
    await capture(page, 'profile-' + width);

    await pair.click();
    const sheet = page.getByRole('dialog', { name: 'Pair laptop' });
    await expect(sheet.getByText('Pairing works in the online demo')).toBeVisible();
    await capture(page, 'profile-pair-error-' + width);
  });

  test('expired permit, empty van and a technician without company rights at ' + width, async ({ page }) => {
    await openProfile(page, width, null);
    await publish(page, [
      { t: 'put', c: 'technicians', doc: {
        ...base, displayName: longName,
        certifications: [
          { ...base.certifications[0], number: 'UDT-FG-4419-2026-000000001', validUntil: '2026-11-01' },
          { ...base.certifications[1], validUntil: '2026-12-12' },
        ],
      } },
      { t: 'remove', c: 'partStock', key: 'stock_van_tech01_aw9hc' },
      { t: 'remove', c: 'partStock', key: 'stock_van_tech01_gsk58' },
      { t: 'remove', c: 'partStock', key: 'stock_van_tech01_seal1200' },
    ]);

    await expect(page.getByRole('heading', { name: longName })).toBeVisible();
    const certificates = card(page, 'Certificates').getByRole('listitem');
    await expect(certificates.filter({ hasText: 'F-gas' })).toContainText('Expired');
    await expect(certificates.filter({ hasText: 'F-gas' })).toContainText('UDT-FG-4419-2026-000000001');
    await expect(certificates.filter({ hasText: 'SEP E' })).toContainText('14 d left');
    await expect(card(page, 'Van stock')).toContainText('Van is empty');
    await expect(card(page, 'This device').getByRole('listitem').filter({ hasText: 'Gemini Nano' })).toContainText('Unavailable');

    await page.getByRole('group', { name: 'Role', exact: true }).getByRole('radio', { name: 'Technician', exact: true }).check();
    await expect(page.getByRole('button', { name: 'Pair laptop' })).toHaveCount(0);
    await fitsWidth(page, width);
    await capture(page, 'profile-worst-' + width);
  });
}
