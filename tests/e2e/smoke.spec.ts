import { expect, test } from '@playwright/test';

test('fixture review shows a result', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Review sample photo' }).click();
  await expect(page.locator('pre')).toContainText('demo_fixture');
});
