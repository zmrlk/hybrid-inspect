import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'reduce' });

for (const width of [320, 390, 1440]) {
  test(`path components keep numbers whole and targets large at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/public/ui-catalog');
    const section = page.getByRole('region', { name: 'Path components' });
    await expect(section).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const cut = await section.locator('.value, .count').evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth).map((el) => el.textContent));
    expect(cut).toEqual([]);

    const amount = section.getByText('12,480.00 EUR', { exact: true });
    const lines = await amount.evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));
    expect(lines).toBeLessThanOrEqual(2);

    const minTarget = width < 761 ? 56 : 44;
    for (const name of ['Photograph nameplate', 'Ask service network']) {
      const box = (await section.getByRole('region', { name: 'Current case C-2293' }).getByRole('link', { name }).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(minTarget);
    }
    const tiles = section.getByRole('navigation', { name: 'Start work' }).locator('.tile');
    const heights = new Set(await tiles.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height))));
    expect(heights.size).toBe(1);
    expect([...heights][0]).toBeGreaterThanOrEqual(56);

    await section.screenshot({ path: `test-results/ui-path-components-${width}.png` });
  });
}

for (const colorScheme of ['light', 'dark'] as const) {
  test(`floating bar is a dark pill on a transparent dock in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/public/ui-catalog');
    const nav = page.getByRole('navigation', { name: 'Technician floating example' });
    await expect(nav).toBeVisible();
    const styles = await nav.evaluate((el) => ({
      dock: getComputedStyle(el.parentElement!).backgroundColor,
      radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
      current: getComputedStyle(el.querySelector('[aria-current="page"]')!).color,
      capture: getComputedStyle(el.querySelector('.capture')!).backgroundColor,
    }));
    expect(styles.dock).toBe('rgba(0, 0, 0, 0)');
    expect(styles.radius).toBeGreaterThan(100);
    expect(styles.current).toBe('rgb(255, 255, 255)');
    expect(styles.capture).toBe('rgb(255, 255, 255)');
    await page.getByRole('region', { name: 'Path components' }).screenshot({ path: `test-results/ui-floating-${colorScheme}.png` });
  });
}

test('sticky action stays one primary and the disabled one keeps its note', async ({ page }) => {
  await page.goto('/#/public/ui-catalog');
  const section = page.getByRole('region', { name: 'Path components' });
  await section.getByRole('button', { name: 'Save customer' }).click();
  await expect(section.getByText('Saved 1 times')).toBeVisible();
  await expect(section.getByRole('button', { name: 'Send claim' })).toBeDisabled();
  await expect(section.getByText('Mask the phone number before sending.')).toBeVisible();
  await section.getByRole('button', { name: 'Start visit' }).click();
  await expect(section.getByText('Saved 2 times')).toBeVisible();
});
