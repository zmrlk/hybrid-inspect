import { expect, test, type Page } from '@playwright/test';

// Case screens that show the step track without a captured photo, and the catalogue with every card variant.
// Long pages keep the scrollbar visible, which narrows the track.
const screens = ['/?case=C-2291#/tech/capture', '/?case=C-2291#/tech/decision', '/?case=C-2291#/tech/close', '/#/public/ui-catalog'];

async function stepNames(page: Page) {
  return page.locator('ol.stepper').evaluateAll(tracks => tracks.map(track => [...track.querySelectorAll('.name')].map(name => {
    // Only the visible name: the hidden ", done" suffix sits outside the text flow.
    const owner = name.querySelector('a') ?? name;
    const text = [...owner.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())!;
    const range = document.createRange();
    range.selectNodeContents(text);
    const lines = new Set([...range.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top)));
    const box = range.getBoundingClientRect();
    return { label: text.textContent!.trim(), lines: lines.size, left: box.left, right: box.right };
  })));
}

for (const width of [360, 390]) {
  for (const screen of screens) {
    test(`case steps keep every name on one line at ${width}px on ${screen.split('#')[1]}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto(screen);
      await expect(page.locator('ol.stepper').first()).toBeVisible();
      for (const names of await stepNames(page)) {
        expect(names.filter(n => n.lines !== 1).map(n => n.label)).toEqual([]);
        for (let i = 1; i < names.length; i++) expect(names[i].left - names[i - 1].right, names[i].label).toBeGreaterThanOrEqual(4);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}
