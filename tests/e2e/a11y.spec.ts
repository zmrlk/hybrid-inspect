import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

// The app turns transitions off for reduced motion, so axe measures settled colours, not a fade.
test.use({ reducedMotion: 'reduce' });

async function audit(page: Page, screen: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  test.info().annotations.push({
    type: 'axe',
    description: JSON.stringify({ screen, violations: violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) })) }),
  });
  expect(blocking.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), screen).toEqual([]);
}

async function demoPhoto(page: Page, id: string) {
  await page.getByRole('button', { name: `Use demo photo ${id}` }).click();
}

async function maskTopRight(page: Page) {
  await page.getByRole('button', { name: 'Mask personal data' }).click();
  const surface = page.getByRole('group', { name: 'Image masking surface' });
  await expect(surface.locator('svg')).toBeAttached();
  const box = (await surface.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.05);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.98, box.y + box.height * 0.45, { steps: 4 });
  await page.mouse.up();
}

test('how it works', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await page.getByRole('link', { name: 'How it works' }).click();
  await expect(page.getByRole('link', { name: 'Back to the app' }).first()).toBeVisible();
  await audit(page, 'how it works');
});

test('photo choice', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await audit(page, 'photo choice');
});

test('review with personal data, mask, re-check and what will be sent', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  await demoPhoto(page, 'case-07');
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await expect(page.getByText('Personal data in the photo', { exact: true })).toBeVisible();
  await audit(page, 'review: personal data');
  await maskTopRight(page);
  await audit(page, 'mask');
  await page.getByRole('button', { name: 'Apply mask' }).click();
  await expect(page.getByText('Re-check after masking')).toBeVisible();
  await audit(page, 're-check');
  await expect(page.getByRole('heading', { name: 'What will be sent' })).toBeVisible();
  await page.getByRole('button', { name: 'Approve card' }).click();
  await audit(page, 'what will be sent');
});

for (const verdict of ['COVERED', 'NOT_COVERED', 'INSUFFICIENT_EVIDENCE']) {
  test(`result ${verdict}`, async ({ page }) => {
    await page.goto(`/?demo=fixture${verdict === 'COVERED' ? '' : `&verdict=${verdict}`}#/tech/legacy-intake`);
    await demoPhoto(page, 'case-03');
    await page.getByRole('button', { name: 'Review on this device' }).click();
    await page.getByRole('button', { name: 'Approve card' }).click();
    await page.getByRole('button', { name: 'Send and check warranty' }).click();
    await expect(page.getByText('Warranty check')).toBeVisible();
    await audit(page, `result ${verdict}`);
  });
}

test('no local model and cloud consent', async ({ page }) => {
  await page.goto('/?demo=fixture&model=unavailable#/tech/legacy-intake');
  await demoPhoto(page, 'case-01');
  await expect(page.getByText('On-device model not available in this browser')).toBeVisible();
  await audit(page, 'no local model');
  await page.getByRole('button', { name: 'Review in the cloud' }).click();
  await audit(page, 'cloud consent');
});

/** Tabs forward until `name` has focus, so the test follows the real focus order. */
async function tabTo(page: Page, role: 'button' | 'textbox', name: string | RegExp) {
  const target = page.getByRole(role, { name });
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return target;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${role} "${name}"`);
}

async function expectVisibleFocus(page: Page) {
  const outline = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(outline.style).not.toBe('none');
  expect(outline.width).toBeGreaterThanOrEqual(2);
}

test('the whole flow works from the keyboard, with a visible focus ring', async ({ page }) => {
  await page.goto('/?demo=fixture#/tech/legacy-intake');
  for (const [role, name] of [
    ['button', 'Use demo photo case-07'],
    ['button', 'Review on this device'],
    ['button', 'Mask personal data'],
    ['button', 'Mask suggested areas'],
    ['button', 'Apply mask'],
  ] as const) {
    await tabTo(page, role, name);
    await expectVisibleFocus(page);
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText('Re-check after masking')).toBeVisible();
  for (const name of ['Approve card', 'Send and check warranty']) {
    await tabTo(page, 'button', name);
    await expectVisibleFocus(page);
    await page.keyboard.press('Enter');
  }
  await expect(page.getByText('Warranty check')).toBeVisible();
});

test('no local model: manual card and cloud consent are reachable from the keyboard', async ({ page }) => {
  await page.goto('/?demo=fixture&model=unavailable#/tech/legacy-intake');
  await tabTo(page, 'button', 'Use demo photo case-01');
  await page.keyboard.press('Enter');
  await tabTo(page, 'button', 'Review in the cloud');
  await expectVisibleFocus(page);
  await page.keyboard.press('Enter');
  await tabTo(page, 'button', 'Cancel');
  await page.keyboard.press('Enter');
  await tabTo(page, 'button', 'Fill in the card manually');
  await expectVisibleFocus(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-origin="manual"]')).toContainText('Manual');
  await audit(page, 'manual card');
});
