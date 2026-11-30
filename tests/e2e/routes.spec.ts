import { expect, test } from '@playwright/test';
import { implementedTitles, screens } from './routeCatalog';

const entryHeadings: Record<string, string> = { '/network/case': 'Case unavailable', '/tech/job': 'Jobs' };
const roleFor = { tech: 'Owner technician', network: 'Administrator', public: null } as const;

test('every catalog screen opens at its address', async ({ page }) => {
  expect(screens.length).toBeGreaterThanOrEqual(25);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'RedactBay' })).toBeVisible();
  for (const side of ['tech', 'network', 'public'] as const) {
    const role = roleFor[side];
    if (role) {
      if (side === 'tech') {
        await page.goto('/#/tech/profile');
        await page.getByRole('group', { name: 'Role', exact: true }).getByRole('radio', { name: role, exact: true }).check();
      } else {
        await page.goto('/#/network/queue');
        await page.getByText(/^Role: /).click();
        await page.getByRole('radio', { name: new RegExp(`^${role}`) }).check();
        await page.getByText(/^Role: /).click();
      }
    }
    for (const screen of screens.filter((s) => s.side === side)) {
      await page.evaluate((p) => { location.hash = `#${p}`; }, screen.path);
      const name = entryHeadings[screen.path] ?? screen.title;
      // Screens built on the prototype carry no page heading; their root landmark has the screen name.
      const anchor = page.getByRole('heading', { level: 1, name, exact: true })
        .or(page.getByRole('main').getByRole('region', { name, exact: true }))
        .or(page.getByRole('main').getByRole('article', { name, exact: true }));
      await expect(anchor.first(), screen.path).toBeVisible();
      if (screen.placeholder) await expect(page.getByText('Not in this demo', { exact: true })).toBeVisible();
      await expect(page.getByText('cannot open this screen'), screen.path).toHaveCount(0);
    }
  }
});

test('role decides what the menu offers and which screens open', async ({ page }) => {
  await page.goto('/#/network/queue');
  await expect(page.getByText('cannot open this screen')).toBeVisible();
  await page.getByText(/^Role: /).click();
  await page.getByRole('radio', { name: /^Warehouse/ }).check();
  const menu = page.getByRole('navigation', { name: 'Service network' });
  await expect(menu.getByRole('link', { name: 'Parts' })).toHaveCount(implementedTitles('network', ['parts']).length);
  await expect(menu.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cases & claims' })).toBeVisible();
  await expect(page.getByText('cannot open this screen')).toHaveCount(0);
});

test('start entries switch side and role; unknown address says so', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Service network' }).click();
  await expect(page).toHaveURL(/#\/network\/queue$/);
  await expect(page.getByRole('navigation', { name: 'Service network' }).getByRole('link', { name: 'Cases & claims' })).toBeVisible();
  await page.goto('/#/nope');
  await expect(page.getByRole('heading', { name: 'Screen not found' })).toBeVisible();
});

test('technician bottom bar has Capture in the middle', async ({ page }) => {
  await page.goto('/#/tech/today');
  const bar = page.getByRole('navigation', { name: 'Technician' });
  const tabs = bar.getByRole('link');
  const labels = implementedTitles('tech', ['today', 'customers', 'capture', 'messages', 'profile']);
  await expect(tabs).toHaveCount(labels.length);
  for (const [index, label] of labels.entries()) {
    await expect(tabs.nth(index)).toHaveAccessibleName(label === 'Messages' ? /^Messages(?: [1-9]\d* unread)?$/ : label);
  }
  const frame = (await bar.boundingBox())!;
  const capture = (await bar.getByRole('link', { name: 'Capture', exact: true }).boundingBox())!;
  expect(capture.x + capture.width / 2).toBeCloseTo(frame.x + frame.width / 2, 0);
});

test('the active case in ?case= survives navigation between screens', async ({ page }) => {
  await page.goto('/?case=case_e2e_1#/tech/today');
  await page.getByRole('navigation', { name: 'Technician' }).getByRole('link', { name: 'Messages' }).click();
  await expect(page).toHaveURL(/\?case=case_e2e_1#\/tech\/messages$/);
  await page.goto('/#/tech/today');
  await expect(page).toHaveURL(/\?case=[0-9a-f-]{36}#\/tech\/today$/);
});
