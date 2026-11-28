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

for (const colorScheme of ['light', 'dark'] as const) {
  test(`inset card uses the page background inside a tonal panel in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/#/public/ui-catalog');
    const card = page.getByRole('region', { name: 'Case activity', exact: true });
    await expect(card).toBeVisible();
    const styles = await card.evaluate((element) => {
      const style = getComputedStyle(element);
      const panel = element.parentElement!;
      let surface = panel.parentElement!;
      while (getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)' && surface.parentElement) {
        surface = surface.parentElement;
      }
      return {
        background: style.backgroundColor,
        panelBackground: getComputedStyle(panel).backgroundColor,
        pageBackground: getComputedStyle(surface).backgroundColor,
        radius: style.borderTopLeftRadius,
        mediumRadius: style.getPropertyValue('--rb-r-md').trim(),
      };
    });
    expect(styles.background).toBe(styles.pageBackground);
    expect(styles.background).not.toBe(styles.panelBackground);
    expect(styles.radius).toBe(styles.mediumRadius);
  });
}

test('the whole active case bar resumes the case on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  const bar = page.getByRole('link', { name: 'Active · C-2284 · AW-9 Resume →', exact: true });
  await expect(bar).toBeVisible();
  const { height } = (await bar.boundingBox())!;
  expect(height).toBeGreaterThanOrEqual(56);
  await bar.click({ position: { x: 5, y: height / 2 } });
  const url = new URL(page.url());
  expect(url.hash).toBe('#/tech/decision');
  expect(url.searchParams.get('case')).toBe('C-2284');
});

test('phone check results use compact rows and a solid privacy badge', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  const badge = page.getByText('On phone', { exact: true });
  const row = page.locator('.row').filter({ has: badge });
  await expect(row).toContainText('Raw photo & GPS (2.84 MB)');
  await expect(row).toHaveCSS('height', '32px');
  await expect(row).toHaveCSS('box-shadow', 'none');
  await expect(badge).toHaveCSS('background-color', 'rgb(10, 10, 10)');
  await expect(badge).toHaveCSS('color', 'rgb(255, 255, 255)');
});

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
  const activity = page.getByRole('region', { name: 'Case activity', exact: true });
  await expect(activity).not.toHaveAttribute('aria-current');
  await select.focus();
  await page.keyboard.press('Enter');
  await expect(activity).toHaveAttribute('aria-current', 'true');
  await expect(activity).toHaveCSS('outline-width', '1px');
  await expect(select).toHaveAttribute('aria-pressed', 'true');
});

for (const width of [390, 1440]) {
  test(`inline field keeps the serial editable and its correction keyboard-accessible at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#/public/ui-catalog');
    const field = page.getByRole('textbox', { name: /^Serial/ });
    const correction = page.getByRole('button', { name: 'Use HX850-26-0186' });
    const frame = page.locator('.field-body').filter({ has: field });
    const caption = frame.getByText('Serial · Mismatch (HX850-26-0186)', { exact: true });
    await expect(caption).toHaveCSS('height', '16px');
    await expect(field).toHaveValue('HX850-26-0168');
    await expect(field).toHaveCSS('border-top-width', '0px');
    await expect(frame).toHaveCSS('border-top-width', '1px');
    await frame.screenshot({ path: `test-results/field-inline-mismatch-${width}.png` });
    await field.focus();
    await page.keyboard.press('Tab');
    await expect(correction).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(field).toHaveValue('HX850-26-0186');
    await expect(frame.getByText('Match', { exact: true })).toBeVisible();
    await expect(field).toHaveAccessibleName('Serial');
    await frame.screenshot({ path: `test-results/field-inline-match-${width}.png` });
    await field.fill('HX850-26-0168');
    await expect(correction).toBeVisible();
  });
}

test('six linked steps, the complete serial and the next action fit inside the case at 390 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  const card = page.getByRole('region', { name: 'Current case C-2291' });
  await expect(card.getByText('Halvorn HX-1200 Mk II Variable-Speed Dual-Seal')).toBeVisible();
  const serial = card.getByText('ID_REF_99887766554433221100', { exact: true });
  await expect(serial).toBeVisible();
  const steps = card.getByRole('list').getByRole('link');
  await expect(steps).toHaveCount(6);
  const bounds = await card.evaluate(el => {
    const box = el.getBoundingClientRect();
    const css = getComputedStyle(el);
    return { left: box.left + parseFloat(css.paddingLeft), right: box.right - parseFloat(css.paddingRight) };
  });
  const textRects = await serial.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return Array.from(range.getClientRects(), r => ({ left: r.left, right: r.right }));
  });
  const children = await card.locator('.meta, .track, .next, .next svg, ol, ol a').evaluateAll(nodes =>
    nodes.map(el => ({ left: el.getBoundingClientRect().left, right: el.getBoundingClientRect().right })));
  for (const rect of [...textRects, ...children]) {
    expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
    expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
  }
  const boxes = await steps.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().toJSON()));
  for (const box of boxes) {
    expect(box.width).toBeGreaterThanOrEqual(55.9);
    expect(box.height).toBeGreaterThanOrEqual(56);
  }
  await card.screenshot({ path: 'test-results/case-linked-390.png' });
});

test('the tab bar renders the supplied unread count and hides zero', async ({ page }) => {
  await page.goto('/#/public/ui-catalog');
  const bar = page.getByRole('navigation', { name: 'Technician example' });
  await expect(bar.getByRole('link', { name: /^Messages/ }).getByText('2')).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Profile', exact: true })).toHaveText('Profile');
});

test('the jury headline uses the phone and desktop type sizes and marks its privacy phrase', async ({ page }) => {
  await page.goto('/#/public/ui-catalog');
  const hero = page.getByRole('heading', { name: 'Keep the customer on the device. Send the network a complete case.' });
  for (const [width, size] of [[390, 30], [1440, 44]]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(hero).toHaveCSS('font-size', size + 'px');
    await expect(hero.locator('mark')).toHaveText('on the device');
    const heading = page.getByRole('heading', { name: 'Today', exact: true });
    await expect(heading).toHaveCSS('font-size', '30px');
    await expect(heading).toHaveCSS('line-height', '36px');
    await hero.screenshot({ path: 'test-results/jury-hero-' + width + '.png' });
  }
});

test('the multiline model fits its value and the address detail shares the check target', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  const model = page.getByRole('textbox', { name: 'Model', exact: true });
  await expect(model).toHaveValue('Tavmelby AW-9');
  await expect(model).toHaveCSS('resize', 'none');
  await page.evaluate(() => document.fonts.ready);
  const singleLine = (await model.boundingBox())!.height;
  expect(singleLine).toBeLessThan(32);
  await page.locator('.field-body').filter({ has: model }).screenshot({ path: 'test-results/multiline-model-390.png' });
  await model.fill('Tavmelby AW-9\nAW9-25-1182\nOutdoor unit');
  expect((await model.boundingBox())!.height).toBeGreaterThan(singleLine * 2);
  expect(await model.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  await model.fill('');
  expect((await model.boundingBox())!.height).toBe(singleLine);

  const share = page.getByRole('checkbox', { name: 'Share site address', exact: true });
  await expect(share).toHaveAccessibleDescription('Hidden');
  await share.check();
  await expect(share).toHaveAccessibleDescription('12 Example Lane, Sampleton');
  const row = page.locator('label').filter({ has: share });
  const rowBox = (await row.boundingBox())!;
  expect(rowBox.height).toBeGreaterThanOrEqual(56);
  expect(await share.boundingBox()).toEqual(rowBox);
  await row.screenshot({ path: 'test-results/site-detail-390.png' });
  await page.getByText('12 Example Lane, Sampleton', { exact: true }).click();
  await expect(share).not.toBeChecked();
});

test('activity time moves below the title only in a timeline narrower than 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  const card = page.getByRole('region', { name: 'Case activity', exact: true });
  const timeline = card.getByRole('list');
  const title = timeline.getByText('Cloud diagnosis · Procedure FA-104', { exact: true });
  const time = timeline.getByText('08:36', { exact: true });
  await expect(title).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect((await timeline.boundingBox())!.width).toBeLessThan(360);

  async function expectTimeBelowTitle() {
    const heading = (await title.boundingBox())!;
    const stamp = (await time.boundingBox())!;
    expect(stamp.y).toBeGreaterThanOrEqual(heading.y + heading.height);
    expect(stamp.x).toBeCloseTo(heading.x, 0);
  }

  await expectTimeBelowTitle();
  await card.screenshot({ path: 'test-results/timeline-390.png' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await timeline.evaluate(el => { el.style.width = '359px'; });
  await expectTimeBelowTitle();
  await timeline.evaluate(el => { el.style.width = '360px'; });
  const heading = (await title.boundingBox())!;
  const stamp = (await time.boundingBox())!;
  expect(stamp.x).toBeGreaterThanOrEqual(heading.x + heading.width);
  expect(stamp.y).toBeLessThan(heading.y + heading.height);
});

test('the cropped stage keeps masks aligned with the centered source image', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  const photo = page.getByRole('img', { name: 'Tavmelby AW-9', exact: true }).locator('..').filter({ hasText: 'Phone' });
  await expect(photo.locator('img')).toHaveCSS('object-fit', 'cover');
  await expect(photo.locator('img')).toHaveCSS('object-position', '50% 50%');
  const frame = (await photo.boundingBox())!;
  expect(frame.height).toBeCloseTo(frame.width * 10 / 16, 0);
  const source = await photo.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth / image.naturalHeight);
  const plane = (await photo.locator('.overlays').boundingBox())!;
  expect(plane.width).toBeCloseTo(Math.max(frame.width, frame.height * source), 0);
  expect(plane.y + plane.height / 2).toBeCloseTo(frame.y + frame.height / 2, 0);
  await photo.screenshot({ path: 'test-results/photo-stage-390.png' });
});

test('long status notes wrap while keeping their serial on one line', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/public/ui-catalog');
  const badge = page.getByText(/^Procedure FA-104 confirmed for AW9-25-1182\. Rinse/);
  const serial = badge.getByText('AW9-25-1182.', { exact: true });
  await expect(serial).toBeVisible();
  const layout = await serial.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rect = el.getBoundingClientRect();
    const box = el.parentElement!.getBoundingClientRect();
    return { lines: range.getClientRects().length, wraps: box.height > rect.height * 1.5, fits: rect.right <= innerWidth };
  });
  expect(layout).toEqual({ lines: 1, wraps: true, fits: true });
});
