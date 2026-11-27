import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

for (const width of [390, 1440]) {
  test(`UI catalog has no serious accessibility violations at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/public/ui-catalog');
    await expect(page.getByRole('heading', { level: 1, name: 'UI catalog' })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/ui-catalog-${width}.png`, fullPage: true });
  });
}

test('UI catalog sheet opens, closes with Escape and keeps one primary action', async ({ page }) => {
  await page.goto('/#/public/ui-catalog');
  await page.getByRole('button', { name: 'Open sheet' }).click();
  const sheet = page.getByRole('dialog', { name: 'What leaves this phone' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Approve and send' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});
