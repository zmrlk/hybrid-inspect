import { expect, test, type Page } from '@playwright/test';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { build } from 'vite';
import type { MemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import type { DraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';
import type { SharedCase, Visit, WorkOrder, PartStock } from '../../../../../src/domain';
import type { DemoSeed } from '../../../../../src/data/repository';

const example: { SharedCase: SharedCase[]; Visit: Visit[]; WorkOrder: WorkOrder[]; PartStock: PartStock[] } =
  JSON.parse(readFileSync(new URL('../../../../../contracts/examples/case-2-espresso-fix-on-site.json', import.meta.url), 'utf8'));
const [shared] = example.SharedCase;
const [visit] = example.Visit;
const [order] = example.WorkOrder;
const [stock] = example.PartStock;
const vanStockId = 'espresso_close_van_gsk58';
const partName = 'Group gasket 8.5 mm';
const caseId = 'espresso_close';
const shipmentId = 'espresso_delivery';

const privateContact = 'Contact only on this device 417';
const peerModule = '/__close-fixture.js';
declare global { interface Window { closeTestRepo: MemoryRepository } }
let peerCode: string;

test.beforeAll(async () => {
  const entry = 'virtual:close-fixture';
  const output = await build({
    configFile: false, logLevel: 'error',
    plugins: [{ name: 'close-fixture', resolveId: (id) => id === entry ? id : undefined,
      load: (id) => id === entry ? [
        "export { createMemoryRepository } from '/src/data/memory/memoryRepository.ts'",
        "export { DEMO_SEED } from '/src/data/memory/seed/index.ts'",
        "export { openDraftStore } from '/src/lib/drafts/activeCaseDraft.ts'",
      ].join('\n') : undefined }],
    build: { write: false, lib: { entry, formats: ['es'] }, rolldownOptions: { input: entry } },
  });
  const bundle = Array.isArray(output) ? output[0] : output;
  if (!('output' in bundle)) throw new Error('Expected a one-shot fixture build.');
  peerCode = bundle.output[0].code;
});

async function prepare(page: Page, { kind = shared.decision!.kind, outcome = null as Visit['outcome'] } = {}) {
  const peer = await page.context().newPage();
  await peer.route('**/__close-fixture', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Visit fixture</title>' }));
  await peer.route('**' + peerModule, (r) => r.fulfill({ contentType: 'text/javascript', body: peerCode }));
  await peer.goto('/__close-fixture');
  const tech = 'tech_01';
  const seed: DemoSeed = {
    cases: [{ ...shared, id: caseId, technicianId: tech, decision: { ...shared.decision!, kind }, payload: { ...shared.payload,
      card: { ...shared.payload.card, equipment: 'Brevaro Duo 2 · Twin-group commercial espresso machine with extended steam assembly' } } }],
    visits: [{ ...visit, status: 'on_site', completedAt: null, outcome, partsUsed: [], technicianId: tech, caseIds: [caseId] }],
    workOrders: [{ ...order, assignedTechnicianId: tech, status: 'in_progress' }],
    partStock: [{ ...stock, id: vanStockId, ownerId: tech, qty: 2 }],
    partShipments: [{ id: shipmentId, networkId: order.networkId, caseId, workOrderId: order.id,
      partNumber: stock.partNumber, qty: 3, fromStockId: 'stock_wh_main_gsk58', toTechnicianId: tech,
      status: 'shipped', createdAt: shared.createdAt, updatedAt: shared.createdAt }],
  };

  await peer.evaluate(async ({ url, seed, privateContact }) => {
    const api: {
      createMemoryRepository: (id: string, seed: DemoSeed) => MemoryRepository;
      DEMO_SEED: DemoSeed; openDraftStore: () => Promise<DraftStore>;
    } = await import(url);
    const repo = api.createMemoryRepository('local', api.DEMO_SEED);
    window.closeTestRepo = repo;
    // Only this test's van stock may match the case, whatever the demo seed holds.
    for (const held of await repo.list('partStock', { ownerId: 'tech_01', location: 'van' })) {
      if (seed.partStock!.some((s) => s.partNumber === held.partNumber)) await repo.remove('partStock', held.id);
    }
    for (const [collection, docs] of Object.entries(seed)) {
      for (const doc of docs) await repo.put(collection as keyof DemoSeed, doc);
    }
    const c = seed.cases![0];
    const store = await api.openDraftStore();
    await store.save({ id: c.id, deviceId: c.deviceId, visitId: c.visitId, workOrderId: c.workOrderId,
      rawPhoto: null, maskedExport: null, note: '', masks: [], review: null, card: c.payload.card,
      site: { ...seed.workOrders![0].site!, contactName: privateContact }, startedAt: c.createdAt, updatedAt: c.createdAt });
    store.close();
  }, { url: peerModule, seed, privateContact });
  await page.goto('/?case=' + caseId + '#/tech/close');
  await expect(page.getByRole('heading', { name: 'Close visit' })).toBeVisible();
  return peer;
}

async function readRecords(peer: Page) {
  return peer.evaluate(async () => {
    const repo = window.closeTestRepo;
    return { visits: await repo.list('visits'), workOrders: await repo.list('workOrders'),
      partStock: await repo.list('partStock'), claims: await repo.list('claims') };
  });
}

test('the A8 report joins a device-only contact to the selected outcome and used part', async ({ page }) => {
  await prepare(page);
  await page.getByRole('checkbox', { name: 'Fixed on first visit' }).check();
  await expect(page.getByRole('button', { name: new RegExp('^' + partName) })).toContainText('1 from van · Restock');
  const outbound: string[] = [];
  page.on('request', (r) => outbound.push(r.url(), r.postData() ?? ''));
  await page.getByRole('button', { name: /^Customer PDF/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Customer report' });
  await expect(sheet.getByText(privateContact)).toBeVisible();
  await expect(sheet.getByText('1 × Group gasket 8.5 mm · BRV-GSK-58', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  expect(outbound.join(' ')).not.toContain(privateContact);
});

test('one gasket is charged once and incomplete submission needs consent', async ({ page }) => {
  const peer = await prepare(page, { kind: 'file_warranty_claim' });
  await page.getByRole('checkbox', { name: 'Fixed on first visit' }).check();
  await expect(page.getByText('BRV-GSK-58 × 3 · shipped')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Prepare a claim draft' }).check();
  await page.getByRole('radio', { name: 'Discarded' }).check();
  await expect(page.getByText('Failed part discarded.')).toBeVisible();

  await page.getByRole('button', { name: 'Close visit' }).evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
  await expect(page.getByRole('heading', { name: 'Visit closed' })).toBeVisible();
  const records = await readRecords(peer);
  const saved = records.visits!.find((v) => v.id === visit.id)!;
  expect(saved).toMatchObject({ outcome: 'fixed', status: 'completed', partsUsed: [{ partNumber: stock.partNumber, qty: 1, from: 'van' }] });
  expect(records.workOrders!.find((o) => o.id === order.id)?.status).toBe('resolved');
  expect(records.partStock!.find((s) => s.id === vanStockId)?.qty).toBe(1);
  const claim = records.claims!.find((c) => c.workOrderId === order.id)!;
  expect(claim.status).toBe('draft');
  expect(claim.check?.missing).toContain('failed_part_kept');

  const replayed = await peer.evaluate(({ visitId, used, claimDraft }) => window.closeTestRepo.closeVisit({
    visitId, outcome: 'fixed', partsUsed: used, workOrderUpdate: { status: 'resolved' }, claimDraft,
  }), { visitId: visit.id, used: saved.partsUsed, claimDraft: claim });
  expect(replayed).toBe(false);

  await page.getByRole('link', { name: 'Back' }).click();
  await page.evaluate(() => { location.hash = '/tech/close'; });
  await expect(page.getByRole('heading', { name: 'Visit closed' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close visit' })).toHaveCount(0);
  const submit = page.getByRole('button', { name: 'Send warranty claim' });
  await expect(submit).toBeDisabled();
  await page.getByRole('checkbox', { name: /Send this claim with/ }).check();
  await submit.click();
  await expect(page.getByText('submitted', { exact: true })).toBeVisible();
  const after = await readRecords(peer);
  expect(after.visits!.find((v) => v.id === visit.id)).toEqual(saved);
  expect(after.partStock!.find((s) => s.id === vanStockId)?.qty).toBe(1);
  expect(after.claims!.filter((c) => c.id === claim.id)).toHaveLength(1);
  expect(after.claims!.find((c) => c.id === claim.id)?.status).toBe('submitted');
});

test('an outcome saved on the decision screen is preselected with its part and no claim row', async ({ page }) => {
  await prepare(page, { outcome: 'fixed' });
  await expect(page.getByRole('checkbox', { name: 'Fixed on first visit' })).toBeChecked();
  await expect(page.getByText('Ready', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp('^' + partName) })).toContainText('1 from van · Restock');
  await expect(page.getByRole('checkbox', { name: 'Prepare a claim draft' })).toHaveCount(0);
});

test('a follow-up leaves the order open without consuming a part or creating a claim', async ({ page }) => {
  const peer = await prepare(page);
  await page.getByRole('checkbox', { name: 'Parts needed · Second visit' }).check();
  await page.getByRole('button', { name: 'Close visit' }).click();
  await expect(page.getByRole('heading', { name: 'Visit closed' })).toBeVisible();
  await expect(page.getByText('No claim attached.')).toBeVisible();
  const records = await readRecords(peer);
  expect(records.visits.find((v) => v.id === visit.id)).toMatchObject({ outcome: 'parts_needed', partsUsed: [] });
  expect(records.workOrders.find((o) => o.id === order.id)?.status).toBe('second_visit_needed');
  expect(records.partStock.find((s) => s.id === vanStockId)?.qty).toBe(2);
  expect(records.claims.filter((c) => c.workOrderId === order.id)).toHaveLength(0);
});

for (const width of [1440, 390]) {
  test('outcome validation and primary action at ' + width + ' px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await prepare(page);
    const submit = page.getByRole('button', { name: 'Close visit' });
    if (process.env.CLOSE_SCREENSHOTS) {
      await page.screenshot({ path: join(process.env.CLOSE_SCREENSHOTS, 'close-form-' + width + '.png') });
    }
    await submit.click();
    await expect(page.getByRole('alert')).toHaveText(/Choose the visit outcome/);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(submit).toBeInViewport({ ratio: 1 });
    // The fixed bottom navigation must not cover the primary action.
    expect(await submit.evaluate((b) => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 2));
    })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const path = process.env.CLOSE_SCREENSHOTS ? join(process.env.CLOSE_SCREENSHOTS, 'close-' + width + '.png') : info.outputPath('close.png');
    await page.screenshot({ path });
    await info.attach('Close visit at ' + width + ' px', { path, contentType: 'image/png' });
  });
}

test('unassigned cases cannot be closed by the active technician', async ({ page }) => {
  const peer = await prepare(page);
  await peer.evaluate(async (id) => {
    const repo = window.closeTestRepo;
    const assigned = (await repo.get('cases', id))!;
    await repo.put('cases', { ...assigned, id: id + '_other', technicianId: 'tech_other' });
  }, caseId);
  await page.goto('/?case=' + caseId + '_other#/tech/close');
  await expect(page.getByText('No approved case for this visit')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close visit' })).toHaveCount(0);
});

test('the demo heat pump case arrives from the decision as fixed at 390 px', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const peer = await prepare(page);
  await peer.evaluate(async () => {
    const repo = window.closeTestRepo;
    const demo = (await repo.get('cases', 'C-2284'))!;
    await repo.put('visits', { ...(await repo.get('visits', demo.visitId!))!, outcome: 'fixed' });
  });
  await page.goto('/?case=C-2284#/tech/close');
  await expect(page.getByRole('heading', { name: 'Close visit' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Current case C-2284' })).toContainText('Tavmelby AW-9');
  await expect(page.getByRole('checkbox', { name: 'Fixed on first visit' })).toBeChecked();
  await expect(page.getByRole('button', { name: /^Drain heater cable/ })).toContainText('1 from van · Restock');
  await expect(page.getByRole('button', { name: /^Customer PDF/ })).toBeVisible();
  const path = process.env.CLOSE_SCREENSHOTS ? join(process.env.CLOSE_SCREENSHOTS, 'close-demo-390.png') : info.outputPath('close-demo.png');
  await page.screenshot({ path });
  await info.attach('Demo case at 390 px', { path, contentType: 'image/png' });
});
