import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

for (const width of [390, 1440]) {
  test(`UI catalog has no accessibility violations at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/public/ui-catalog');
    await expect(page.getByRole('heading', { level: 1, name: 'UI catalog' })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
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

test('case controls preserve the manual reference and require both safety checks', async ({ page }) => {
  await page.goto('/#/public/ui-catalog');
  const step = page.getByRole('checkbox', { name: 'Remove side guard panel' });
  await expect(step).toBeDisabled();
  await page.getByLabel('Switch off main breaker').check();
  await expect(step).toBeDisabled();
  await page.getByLabel('Wait 5 min for fan stop').check();
  await step.check();
  await expect(step).toBeChecked();
  await page.getByRole('tab', { name: 'Steps' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Manual' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('link', { name: 'AW-9 Manual p. 14' })).toHaveAttribute('href', /#page=14$/);
});

test('saved views filter the compact table and keyboard selection follows the record', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  await page.getByRole('button', { name: 'Fixed 2' }).click();
  const table = page.getByRole('table', { name: 'Cases & claims' });
  await expect(table.getByRole('button')).toHaveCount(2);
  const select = table.getByRole('button', { name: 'C-2284' });
  await select.focus();
  await page.keyboard.press('Enter');
  await expect(select).toHaveAttribute('aria-pressed', 'true');
});
