import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import type { SharedCase, Visit, WorkOrder, PartStock } from '../../../../../src/domain';
import type { DemoSeed } from '../../../../../src/data/repository';

const example: { SharedCase: SharedCase[]; Visit: Visit[]; WorkOrder: WorkOrder[]; PartStock: PartStock[] } =
  JSON.parse(readFileSync(new URL('../../../../../contracts/examples/case-2-espresso-fix-on-site.json', import.meta.url), 'utf8'));
const [shared] = example.SharedCase;
const [visit] = example.Visit;
const [order] = example.WorkOrder;
const [stock] = example.PartStock;
const partName = 'Group gasket 8.5 mm';
const caseId = 'espresso_close';
const shipmentId = 'espresso_delivery';

async function prepare(page: Page) {
  await page.goto('/?case=' + caseId + '#/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const tech = 'tech_01';
  const seed: DemoSeed = {
    cases: [{ ...shared, id: caseId, technicianId: tech, payload: { ...shared.payload,
      card: { ...shared.payload.card, equipment: 'Brevaro Duo 2 · Twin-group commercial espresso machine with extended steam assembly' } } }],
    visits: [{ ...visit, status: 'on_site', completedAt: null, outcome: null, partsUsed: [], technicianId: tech, caseIds: [caseId] }],
    workOrders: [{ ...order, assignedTechnicianId: tech, status: 'in_progress' }],
    partStock: [{ ...stock, ownerId: tech, qty: 2 }],
    partShipments: [{ id: shipmentId, networkId: order.networkId, caseId, workOrderId: order.id,
      partNumber: stock.partNumber, qty: 3, fromStockId: 'stock_wh_main_gsk58', toTechnicianId: tech,
      status: 'shipped', createdAt: shared.createdAt, updatedAt: shared.createdAt }],
  };

  // A network-side peer supplies an open version of the completed contract example before the screen opens.
  await page.evaluate((records) => {
    const peer = new BroadcastChannel('redactbay-demo:local');
    return new Promise<void>((resolve) => {
      peer.onmessage = ({ data }) => { if (data.t === 'state') { peer.close(); resolve(); } };
      for (const [c, docs] of Object.entries(records)) for (const doc of docs) peer.postMessage({ t: 'put', c, doc });
      peer.postMessage({ t: 'hello' });
    });
  }, seed);
  await page.evaluate(() => { location.hash = '/tech/close'; });
  await expect(page.getByRole('heading', { name: 'Complete visit' })).toBeVisible();
}

async function readRecords(page: Page): Promise<DemoSeed> {
  return page.evaluate(() => new Promise((resolve) => {
    const peer = new BroadcastChannel('redactbay-demo:local');
    peer.onmessage = ({ data }) => {
      if (data.t !== 'state') return;
      peer.close();
      resolve(Object.fromEntries(data.docs));
    };
    peer.postMessage({ t: 'hello' });
  }));
}

test('one gasket is charged once, the report stays local and incomplete submission needs consent', async ({ page }) => {
  await prepare(page);
  await page.getByRole('radio', { name: 'Fixed on this visit' }).check();
  await page.getByRole('button', { name: 'Use one more ' + partName }).click();
  await expect(page.getByText('BRV-GSK-58 × 3 · shipped')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Prepare a claim draft' }).check();
  await page.getByRole('radio', { name: 'Discarded' }).check();
  await expect(page.getByText('Failed part discarded.')).toBeVisible();

  const outbound: string[] = [];
  page.on('request', (r) => outbound.push(r.url(), r.postData() ?? ''));
  await page.getByRole('button', { name: 'Preview' }).click();
  const sheet = page.getByRole('dialog', { name: 'Customer report' });
  await expect(sheet.getByText('Shift manager')).toBeVisible();
  await expect(sheet.getByText('1 × Group gasket 8.5 mm · BRV-GSK-58', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  expect(outbound.join(' ')).not.toContain('Shift manager');

  await page.getByRole('button', { name: 'Complete visit' }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(page.getByRole('heading', { name: 'Visit completed' })).toBeVisible();
  const records = await readRecords(page);
  const saved = records.visits!.find((v) => v.id === visit.id)!;
  expect(saved).toMatchObject({ outcome: 'fixed', status: 'completed', partsUsed: [{ partNumber: stock.partNumber, qty: 1, from: 'van' }] });
  expect(records.workOrders!.find((o) => o.id === order.id)?.status).toBe('resolved');
  expect(records.partStock!.find((s) => s.id === stock.id)?.qty).toBe(1);
  const claim = records.claims!.find((c) => c.workOrderId === order.id)!;
  expect(claim.status).toBe('draft');
  expect(claim.check?.missing).toContain('failed_part_kept');

  await page.getByRole('link', { name: 'Back to case' }).click();
  await page.evaluate(() => { location.hash = '/tech/close'; });
  await expect(page.getByRole('heading', { name: 'Visit completed' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete visit' })).toHaveCount(0);
  const submit = page.getByRole('button', { name: 'Send warranty claim' });
  await expect(submit).toBeDisabled();
  await page.getByRole('checkbox', { name: /Send this claim with/ }).check();
  await submit.click();
  await expect(page.getByText('submitted', { exact: true })).toBeVisible();
  const after = await readRecords(page);
  expect(after.visits!.find((v) => v.id === visit.id)).toEqual(saved);
  expect(after.partStock!.find((s) => s.id === stock.id)?.qty).toBe(1);
  expect(after.claims!.filter((c) => c.id === claim.id)).toHaveLength(1);
  expect(after.claims!.find((c) => c.id === claim.id)?.status).toBe('submitted');
});

for (const width of [1440, 390]) {
  test('outcome validation and primary action at ' + width + ' px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await prepare(page);
    const submit = page.getByRole('button', { name: 'Complete visit' });
    if (process.env.CLOSE_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.CLOSE_SCREENSHOTS, 'close-form-' + width + '.png') });
    }
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText(/Choose the visit outcome/);
    await expect(submit).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const path = process.env.CLOSE_SCREENSHOTS ? join(process.env.CLOSE_SCREENSHOTS, 'close-' + width + '.png') : info.outputPath('close.png');
    await page.screenshot({ path });
    await info.attach('Close visit at ' + width + ' px', { path, contentType: 'image/png' });
  });
}

test('unassigned cases cannot be closed by the active technician', async ({ page }) => {
  await page.goto('/?case=case_es_0002#/tech/close');
  await expect(page.getByText('No approved case for this visit')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete visit' })).toHaveCount(0);
});
