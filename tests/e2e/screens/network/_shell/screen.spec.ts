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
    await expect(menu.getByRole('link', { current: 'page' })).toHaveText('Cases and claims');
    await expect(menu.getByRole('link', { name: 'Admin' })).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('menu.png') });
    await menu.getByRole('link', { name: 'Parts' }).click();
    await expect(page).toHaveURL(/#\/network\/parts$/);
    await expect(page.getByRole('dialog')).toBeHidden();
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu.getByRole('link', { current: 'page' })).toHaveText('Parts');
    if (width === 390) {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
    }
  });
}
