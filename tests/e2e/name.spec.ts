import { expect, test } from '@playwright/test';

// Link previews and search results read the static <title> before any script runs.
test('the page is named RedactBay before and after the app starts', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('<title>RedactBay</title>');
  await page.goto('/');
  await expect(page).toHaveTitle('RedactBay');
});
