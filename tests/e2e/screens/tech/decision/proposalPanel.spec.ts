import { expect, test } from '@playwright/test';

for (const width of [390, 1440]) {
  test(`compares the checked repair and stop decisions at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-11-28T12:00:00Z'));
    for (const [id, result] of [['C-2284', 'Catalogue action accepted'], ['C-2291', 'STOP · Work halted']]) {
      await page.goto('/?case=' + id + '#/tech/decision');
      const panel = page.getByRole('region', { name: 'Decision details' });
      await expect(panel.getByText(result, { exact: true })).toBeVisible();
      if (id === 'C-2284') {
        await expect(panel.getByText(/Code checked this answer against the approved catalogue/)).toBeVisible();
        await expect(panel).not.toContainText('not saved');
        await expect(panel).not.toContainText(/fa_|doc_/);
      }
      await panel.scrollIntoViewIfNeeded();
      expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/panel-${id}-${width}.png` : testInfo.outputPath(id + '.png') });
    }
  });
}
