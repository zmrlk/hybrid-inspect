import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// Playwright cannot run `import.meta.glob`, so the route table is read from the same files the router loads.
const screens = readdirSync('src/screens', { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('route.ts'))
  .map((f) => {
    const src = readFileSync(join('src/screens', f), 'utf8');
    const field = (name: string) => src.match(new RegExp(`${name}: '([^']+)'`))![1];
    return { path: field('path'), side: field('side'), title: field('title') };
  })
  .filter((s) => s.path !== '/tech/legacy-intake');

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
      await expect(page.getByRole('heading', { level: 1, name: screen.title, exact: true }), screen.path).toBeVisible();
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
  await expect(menu.getByRole('link', { name: 'Parts' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Cases & claims' })).toBeVisible();
  await expect(page.getByText('cannot open this screen')).toHaveCount(0);
});

test('start entries switch side and role; unknown address says so', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Service network' }).click();
  await expect(page).toHaveURL(/#\/network\/queue$/);
  await expect(page.getByRole('navigation', { name: 'Service network' }).getByRole('link', { name: 'Admin' })).toBeVisible();
  await page.goto('/#/nope');
  await expect(page.getByRole('heading', { name: 'Screen not found' })).toBeVisible();
});

test('technician bottom bar has Capture in the middle', async ({ page }) => {
  await page.goto('/#/tech/today');
  const tabs = page.getByRole('navigation', { name: 'Technician' }).getByRole('link');
  await expect(tabs).toHaveText(['Today', 'Customers', 'Capture', 'Messages', 'Profile']);
});

test('the active case in ?case= survives navigation between screens', async ({ page }) => {
  await page.goto('/?case=case_e2e_1#/tech/today');
  await page.getByRole('navigation', { name: 'Technician' }).getByRole('link', { name: 'Messages' }).click();
  await expect(page).toHaveURL(/\?case=case_e2e_1#\/tech\/messages$/);
  await page.goto('/#/tech/today');
  await expect(page).toHaveURL(/\?case=[0-9a-f-]{36}#\/tech\/today$/);
});
