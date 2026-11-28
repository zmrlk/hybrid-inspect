import { expect, test, type Page } from '@playwright/test';
import pump from '../../../../../contracts/examples/case-3-industrial-pump-stop.json' with { type: 'json' };

const longName = 'Halvorn HX-1200 Mk II variable-speed industrial pump with dual mechanical seals';

async function publish(page: Page, collection: string, docs: unknown[]) {
  await page.evaluate(({ collection, docs }) => {
    const peer = new BroadcastChannel('redactbay-demo:local');
    for (const doc of docs) peer.postMessage({ t: 'put', c: collection, doc });
    peer.close();
  }, { collection, docs });
}

/** A submitted claim like the STOP case C-2291, published from another tab as the technician's send would. */
async function openSubmitted(page: Page, id: string, missing: string[] = []) {
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto('/?demo=fixture&model=unavailable');
  await page.getByRole('link', { name: /^Service network\b/i }).click();
  await expect(page.getByRole('table', { name: 'Case queue' })).toBeVisible();
  const shared = structuredClone(pump.SharedCase[0]);
  shared.id = id;
  shared.payload.card.equipment = longName;
  const claim = structuredClone(pump.WarrantyClaim[0]);
  claim.id = `claim_${id}`;
  claim.caseIds = [id];
  claim.status = 'submitted';
  for (const kind of missing) (claim.evidence as Record<string, { present: boolean }>)[kind].present = false;
  shared.claimId = claim.id;
  await publish(page, 'claims', [{ ...claim, decision: null, check: null, history: claim.history.filter(h => ['draft', 'submitted'].includes(h.status)) }]);
  await publish(page, 'cases', [shared]);
  await page.getByRole('button', { name: /^All/ }).click();
  await page.getByRole('searchbox').fill(id);
  await page.getByRole('table', { name: 'Case queue' }).getByRole('row').nth(1).click();
  await page.getByRole('link', { name: `Adjudicate ${id}` }).click();
  await expect(page.getByRole('heading', { name: `Claim · ${id}` })).toBeVisible();
}

for (const width of [1440, 390]) {
  test(`an empty claim links directly to the queue at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/?demo=fixture');
    await page.getByRole('link', { name: /^Service network\b/i }).click();
    await page.evaluate(() => { location.hash = '/network/claim'; });
    const view = page.getByRole('region', { name: 'Warranty claim', exact: true });
    await expect(view.getByRole('heading', { level: 1 })).toHaveText('Warranty claim');
    const link = view.getByRole('link', { name: 'Open a claim from Cases & claims' });
    await expect(link).toBeVisible();
    await expect(view.getByRole('button')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`empty-claim-${width}.png`) });
    await link.click();
    await expect(page.getByRole('table', { name: 'Case queue' })).toBeVisible();
  });

  test(`officer rejects an excluded claim with its clause at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openSubmitted(page, 'C-9906');
    await expect(page.getByRole('heading', { name: 'Evidence · 5 of 5' })).toBeVisible();
    const verdict = page.getByRole('region', { name: /^Excluded · p\. 3/ });
    await expect(verdict).toContainText('“Scorch marks on an impeller vane are evidence of thermal overload.”');
    const primary = page.getByRole('button', { name: 'Reject & send quote' });
    await expect(primary).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('heading', { name: 'Claim · C-9906' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await info.attach(`claim-${width}.png`, { body: await page.screenshot({ path: info.outputPath(`claim-${width}.png`), fullPage: true }), contentType: 'image/png' });

    await primary.click();
    await expect(page.getByText('Unjustified', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reject & send quote' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Accept goodwill' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Unjustified' })).toContainText('Scorch marks');
  });
}

test('missing evidence turns the main action into a request and the status returns', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSubmitted(page, 'C-9907', ['nameplate_photo', 'commissioning_record']);
  await expect(page.getByRole('heading', { name: 'Evidence · 3 of 5' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Needs info' })).toContainText('Request readable nameplate');
  await expect(page.getByRole('button', { name: 'Reject & send quote' })).toHaveCount(0);
  await info.attach('claim-missing-1440.png', { body: await page.screenshot({ path: info.outputPath('claim-missing-1440.png') }), contentType: 'image/png' });
  await page.getByRole('button', { name: 'Request 2 missing items' }).click();
  await expect(page.getByRole('region', { name: 'Returned' })).toContainText('Please send: nameplate photo, commissioning record.');
  await expect(page.getByText('Returned', { exact: true }).first()).toBeVisible();
});

test('a claim the technician has not sent yet cannot be decided', async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto('/?demo=fixture&model=unavailable&case=C-2291');
  await page.getByRole('link', { name: /^Service network\b/i }).click();
  await expect(page.getByRole('table', { name: 'Case queue' })).toBeVisible();
  await page.evaluate(() => { location.hash = '/network/claim'; });
  await expect(page.getByRole('heading', { name: 'Claim · C-2291' })).toBeVisible();
  await expect(page.getByText('The technician has not sent this claim yet')).toBeVisible();
  await expect(page.getByRole('button', { name: /Reject|Accept|Request/ })).toHaveCount(0);
});

test('the technician role is refused', async ({ page }) => {
  await page.route(/^https:\/\//, route => route.abort());
  await page.goto('/?demo=fixture&model=unavailable&case=C-2291#/network/claim');
  await expect(page.getByText('Role: Owner technician')).toBeVisible();
  await expect(page.getByText('Access restricted')).toBeVisible();
  await expect(page.getByRole('button', { name: /Reject|Accept goodwill|Request/ })).toHaveCount(0);
});
