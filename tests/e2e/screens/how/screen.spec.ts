import { join } from 'node:path';
import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test(`opens from Start and both role menus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const guide = page.getByRole('link', { name: 'How it works', exact: true });
    const title = page.getByRole('heading', { level: 1, name: 'How it works' });
    const start = page.getByRole('link', { name: 'Start', exact: true });

    await guide.click();
    await expect(title).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toHaveCount(4);
    await expect(page.getByRole('link', { name: /Look up an address/ })).toContainText('Nominatim');
    await expect(page.getByRole('link', { name: /^Read the nameplate/ })).toContainText('serial number');
    await expect(page.getByRole('link', { name: /^Read the source badge/ })).toContainText('Manual');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (process.env.HOW_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.HOW_SCREENSHOTS, `how-${width}.png`), fullPage: true });
    }

    await start.click();
    await page.getByRole('link', { name: /Technician ·/ }).click();
    await page.getByRole('link', { name: 'Profile', exact: true }).click();
    await guide.click();
    await expect(title).toBeVisible();

    await start.click();
    await page.getByRole('link', { name: /Service Network ·/ }).click();
    if (width === 390) await page.getByRole('button', { name: 'Menu' }).click();
    await guide.click();
    await expect(title).toBeVisible();
    await page.getByRole('link', { name: /^Ask the manual/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Documentation' })).toBeVisible();
    await expect(page.getByText('Tavmelby AW-9')).toBeVisible();

    await page.evaluate(() => localStorage.setItem('redactbay.locale', 'pl'));
    await page.goto('/#/how');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Jak to działa' })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Zapytaj o instrukcję/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}
