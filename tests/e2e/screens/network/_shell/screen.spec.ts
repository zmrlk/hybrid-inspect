import { expect, test } from '@playwright/test';

const sections = ['Cases and claims', 'Devices', 'Partners', 'Library', 'Parts', 'Results', 'Admin'];

for (const width of [1440, 390]) {
  test(`network sections and current page at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Service network', exact: true }).click();
    const menu = page.getByRole('navigation', { name: width === 390 ? 'Service network menu' : 'Service network', exact: true });
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu.getByRole('link')).toHaveText(sections);
    await expect(menu.locator('a[aria-current="page"]')).toHaveText('Cases and claims');
    await expect(menu.getByRole('link', { name: 'Admin' })).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('menu.png') });
    await menu.getByRole('link', { name: 'Parts' }).click();
    await expect(page).toHaveURL(/#\/network\/parts$/);
    await expect(page.getByRole('dialog')).toBeHidden();
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu.locator('a[aria-current="page"]')).toHaveText('Parts');
    if (width === 390) {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
    }
  });
}

for (const width of [1440, 390]) {
  test(`denied deep link and recovery at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Technician', exact: true }).click();
    await page.evaluate(() => { location.hash = '/network/dispatch'; });

    await expect(page.getByRole('heading', { name: 'Visits and technicians' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Access restricted');
    await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
    const recover = page.getByRole('link', { name: 'Choose workspace' });
    await expect(recover).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('restricted.png') });

    await recover.click();
    await page.goBack();
    await expect(page.getByRole('status')).toContainText('Access restricted');
    await page.goBack();
    await expect(page).toHaveURL(/#\/tech\/today$/);
  });
}

test('switching workspaces keeps the case and the open application session', async ({ page }) => {
  await page.goto('/?case=case_heat_pump');
  const origin = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('link', { name: 'Service network', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Admin', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'RedactBay Network', exact: true }).click();
  await page.getByRole('link', { name: 'Technician', exact: true }).click();
  await expect(page).toHaveURL(/#\/tech\/today$/);
  await expect(page.getByRole('navigation', { name: 'Technician' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('case')).toBe('case_heat_pump');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(origin);
});
