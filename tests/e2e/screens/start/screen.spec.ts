import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('both sides open from the start page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Technician · Phone 390' }).click();
  await expect(page).toHaveURL(/#\/tech\/today$/);
  await expect(page.getByRole('navigation', { name: 'Technician' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'Service Network · 1440' }).click();
  await expect(page).toHaveURL(/#\/network\/queue$/);
  await expect(page.getByRole('navigation', { name: 'Service network' })).toBeVisible();
});

test('the AI badge reports the browser model as it is', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Manual mode')).toBeVisible();
  await expect(page.getByText('On device AI ready')).toHaveCount(0);

  await page.addInitScript(() => {
    (window as unknown as { LanguageModel: unknown }).LanguageModel = { availability: async () => 'available' };
  });
  await page.goto('/');
  await expect(page.getByText('On device AI ready')).toBeVisible();
});

test('start page has no axe violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Try the demo' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});

for (const width of [1440, 390]) {
  test(`start page evidence at ${width} px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Try the demo' })).toBeVisible();
    await page.screenshot({ path: info.outputPath(`start-${width}.png`), fullPage: true, animations: 'disabled' });
  });
}
