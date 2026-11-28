import { expect, test } from '@playwright/test';

for (const side of ['tech', 'network'] as const) {
  test(side + ' conversation keeps codes whole at 390px', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?case=C-2284#/');
    if (side === 'network') {
      await page.getByRole('link', { name: 'Service network', exact: true }).click();
    }
    await page.evaluate(path => { location.hash = path; }, side === 'tech' ? '/tech/messages' : '/network/case');
    const message = page.getByRole('list', { name: 'Conversation' })
      .getByRole('listitem').filter({ hasText: 'Procedure FA-104 confirmed' });
    await expect(message).toContainText('Procedure FA-104 confirmed for AW9-25-1182.');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const code of ['FA-104', 'AW9-25-1182']) {
      const bounds = await message.evaluate((row, code) => {
        const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          const start = node.textContent?.indexOf(code) ?? -1;
          if (start < 0) continue;
          const range = document.createRange();
          range.setStart(node, start);
          range.setEnd(node, start + code.length);
          const rects = Array.from(range.getClientRects());
          const card = row.getBoundingClientRect();
          return { lines: rects.length, inside: rects.every(r => r.left >= card.left && r.right <= card.right && r.right <= innerWidth) };
        }
        return null;
      }, code);
      expect(bounds, code).toEqual({ lines: 1, inside: true });
    }
    await message.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(side + '-numbers-390.png') });
  });
}
