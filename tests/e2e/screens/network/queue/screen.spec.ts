import { expect, test, type Page } from '@playwright/test';
import pump from '../../../../../contracts/examples/case-3-industrial-pump-stop.json' with { type: 'json' };
import heat from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json' with { type: 'json' };

const longName = 'Halvorn HX-1200 Mk II variable-speed industrial pump with dual mechanical seals';

async function enterQueue(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: undefined });
  });
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto('/');
  await page.getByRole('link', { name: 'Service network', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Case queue' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Needs decision/ })).toHaveAttribute('aria-pressed', 'true');
}

async function publish(page: Page, collection: string, docs: unknown[]) {
  await page.evaluate(({ collection, docs }) => {
    const peer = new BroadcastChannel('redactbay-demo:local');
    for (const doc of docs) peer.postMessage({ t: 'put', c: collection, doc });
    peer.close();
  }, { collection, docs });
}

function submittedClaim(caseId: string) {
  const claim = structuredClone(pump.WarrantyClaim[0]);
  claim.id = `claim_${caseId}`;
  claim.caseIds = [caseId];
  claim.status = 'submitted';
  return { ...claim, decision: null, history: claim.history.filter(entry => ['draft', 'submitted'].includes(entry.status)) };
}

for (const width of [1440, 390]) {
  test(`urgent STOP opens its case without a model at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await enterQueue(page);
    const more = page.getByRole('button', { name: 'More filters', exact: true });
    const target = await more.boundingBox();
    expect(Math.min(target?.width ?? 0, target?.height ?? 0)).toBeGreaterThanOrEqual(width === 390 ? 56 : 44);
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    for (const name of [/^Urgent/, /^Complete/, /^Suggested unjustified/]) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    const stop = structuredClone(pump.SharedCase[0]);
    stop.id = 'C-9901';
    stop.payload.card.equipment = longName;
    const claim = submittedClaim(stop.id);
    stop.claimId = claim.id;
    await publish(page, 'claims', [claim]);
    await publish(page, 'cases', [stop]);
    await page.getByRole('searchbox').fill(stop.id);
    await page.getByRole('button', { name: /^Missing evidence/ }).click();
    await expect(page.getByRole('heading', { name: 'No matching cases' })).toBeVisible();
    await page.getByRole('button', { name: /^STOP/ }).click();
    const table = page.getByRole('table', { name: 'Case queue' });
    await expect(table.getByText('STOP', { exact: true })).toBeVisible();
    const action = page.getByRole('link', { name: 'Adjudicate C-9901' });
    await expect(action).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('AI summary unavailable', { exact: true })).toBeVisible();
    await expect(table).not.toContainText(/On device|Cloud/);
    const link = table.getByRole('link', { name: new RegExp(longName) });
    await link.scrollIntoViewIfNeeded();
    await expect(link).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await info.attach(`worst-${width}.png`, { body: await page.screenshot({ path: info.outputPath(`worst-${width}.png`) }), contentType: 'image/png' });
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(url => url.hash === '#/network/case' && url.searchParams.get('case') === stop.id);
    await expect(page.getByRole('heading', { name: 'Case', exact: true })).toBeVisible();
  });
}

test('long queues, missing evidence and empty searches keep network navigation available', async ({ page }) => {
  await enterQueue(page);
  await page.getByRole('button', { name: /^All/ }).click();
  const bulk = Array.from({ length: 36 }, (_, i) => {
    const c = structuredClone(heat.SharedCase[0]);
    c.id = `case_extra_${i}`;
    c.payload.card.equipment = longName;
    return c;
  });
  bulk[0].payload.card.symptom = '';
  await publish(page, 'cases', bulk);
  await page.getByRole('searchbox').fill('case_extra_');
  const table = page.getByRole('table', { name: 'Case queue' });
  await expect(table.getByRole('link')).toHaveCount(20);
  await page.getByRole('button', { name: 'Show more cases' }).click();
  await expect(table.getByRole('link')).toHaveCount(36);
  await page.getByRole('button', { name: /^Missing evidence/ }).click();
  await expect(table.getByRole('link')).toHaveCount(1);
  await expect(table.getByRole('link')).toHaveAttribute('href', /case=case_extra_0#/);
  await page.getByRole('button', { name: 'More filters' }).click();
  await page.getByRole('button', { name: /^Complete/ }).click();
  await expect(table.locator('a[href*="case=case_extra_0#"]')).toHaveCount(0);
  await expect(table.getByRole('link')).toHaveCount(20);
  const stop = structuredClone(pump.SharedCase[0]);
  stop.id = 'case_extra_stop';
  const claim = submittedClaim(stop.id);
  stop.claimId = claim.id;
  await publish(page, 'claims', [claim]);
  await publish(page, 'cases', [stop]);
  await page.getByRole('button', { name: /^Suggested unjustified/ }).click();
  await expect(table.getByRole('link')).toHaveCount(1);
  await expect(table.getByRole('link')).toHaveAttribute('href', /case=case_extra_stop#/);
  await page.getByRole('button', { name: /^Urgent/ }).click();
  await expect(table.getByRole('link')).toHaveCount(1);
  await page.getByRole('searchbox').fill('no-such-device');
  await expect(page.getByRole('heading', { name: 'No matching cases' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(table.getByRole('link')).toHaveCount(20);
  await page.getByRole('searchbox').fill('no-such-device');
  await page.getByRole('link', { name: 'Devices', exact: true }).click();
  await expect(page).toHaveURL(/#\/network\/devices$/);
});

test('selection updates the verdict, timeline and adjudication destination', async ({ page }) => {
  await enterQueue(page);
  const c = structuredClone(pump.SharedCase[0]);
  c.id = 'C-9902';
  c.payload.card.equipment = 'Northgate sample pump';
  const claim = submittedClaim(c.id);
  c.claimId = claim.id;
  await publish(page, 'claims', [claim]);
  await publish(page, 'cases', [c]);
  const row = page.getByRole('row').filter({ hasText: c.id });
  await row.getByRole('button').focus();
  await page.keyboard.press('Space');
  const panel = page.getByRole('region', { name: 'Selected case' });
  await expect(panel).toContainText(c.payload.card.equipment);
  await expect(panel).toContainText(c.decision.docAnswer.citations[0].quote);
  await expect(panel.getByRole('list', { name: 'Case activity' })).toBeVisible();
  await page.getByRole('link', { name: 'Adjudicate C-9902' }).click();
  await expect(page).toHaveURL(url => url.hash === '#/network/claim' && url.searchParams.get('case') === c.id);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the four walkthrough cases in the ${colorScheme} network queue`, async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await enterQueue(page);
    const table = page.getByRole('table', { name: 'Case queue' });
    await expect(table.getByRole('link')).toHaveCount(2);
    await expect(table).toContainText('STOP · SR-04');
    await expect(table).toContainText('C-2290');
    await expect(table).toContainText('Unreadable');
    await expect(page.getByRole('link', { name: 'Adjudicate C-2291' })).toBeVisible();
    await expect(page.getByText('AI summary unavailable', { exact: true })).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const file = `queue-${colorScheme}-1440.png`;
    await info.attach(file, { body: await page.screenshot({ path: info.outputPath(file) }), contentType: 'image/png' });
    await page.getByRole('button', { name: /^Fixed/ }).click();
    await expect(table.getByRole('link')).toHaveCount(2);
    await expect(table).toContainText('C-2288');
    await expect(table).toContainText('C-2284');
    await page.getByRole('button', { name: /^All/ }).click();
    await expect(table.getByRole('link')).toHaveCount(4);
    await page.getByRole('searchbox').fill('Northgate');
    await expect(table.getByRole('link')).toHaveCount(1);
    await expect(table).toContainText('C-2290');
  });
}
