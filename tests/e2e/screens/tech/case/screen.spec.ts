import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import type { MemoryRepository } from '../../../../../src/data/memory/memoryRepository';
import type { DraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';

declare global {
  interface Window {
    caseFixtures: {
      createMemoryRepository: typeof import('../../../../../src/data/memory/memoryRepository').createMemoryRepository;
      buildSeed: typeof import('../../../../../src/data/memory/seed').buildSeed;
      openDraftStore: typeof import('../../../../../src/lib/drafts/activeCaseDraft').openDraftStore;
    };
    visitRepo: MemoryRepository;
    visitDrafts: DraftStore;
  }
}

// A second tab supplies synthetic repository records and uses the same draft API as Capture and Check.
let fixtureScript: string;
test.beforeAll(async () => {
  const entry = resolve('tests/e2e/screens/tech/case/fixtures.js');
  const result = await build({
    configFile: false, logLevel: 'silent',
    plugins: [{
      name: 'visit-fixtures',
      resolveId: id => id === entry ? entry : null,
      load: id => id === entry ? `
        export { createMemoryRepository } from '/src/data/memory/memoryRepository';
        export { buildSeed } from '/src/data/memory/seed';
        export { openDraftStore } from '/src/lib/drafts/activeCaseDraft';
      ` : null,
    }],
    build: { write: false, lib: { entry, name: 'caseFixtures', formats: ['iife'] } },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!('output' in bundle) || bundle.output[0].type !== 'chunk') throw new Error('Missing browser fixture');
  fixtureScript = bundle.output[0].code;
});

async function peerTab(page: Page) {
  const peer = await page.context().newPage();
  await peer.route('**/visit-fixture.html', route => route.fulfill({ contentType: 'text/html', body: '<title>Visit fixture</title>' }));
  await peer.goto('/visit-fixture.html');
  await peer.addScriptTag({ content: fixtureScript });
  await peer.evaluate(async () => {
    const { createMemoryRepository, buildSeed, openDraftStore } = window.caseFixtures;
    window.visitRepo = createMemoryRepository('local', buildSeed());
    window.visitDrafts = await openDraftStore();
  });
  return peer;
}

const checklist = (page: Page) => page.getByRole('list', { name: 'Checklist' });
const caseUrl = (id: string) => '/?case=' + id + '#/tech/case';
async function evidence(page: Page, name: string) {
  if (process.env.CASE_SCREENSHOTS) {
    await page.screenshot({ path: join(process.env.CASE_SCREENSHOTS, name + '.png'), fullPage: true });
  }
}

test('arrival and the local photo, review and export restore the correct checklist', async ({ page }) => {
  const peer = await peerTab(page);
  const id = 'visit_0010';
  await page.goto(caseUrl(id));
  const serialCheck = page.getByRole('checkbox', { name: 'Match the serial number on the device.' });
  await serialCheck.focus();
  await page.keyboard.press('Space');
  await expect(serialCheck).toBeChecked();
  await page.getByRole('button', { name: 'Confirm arrival' }).click();
  await expect(page.getByRole('heading', { name: 'Capture the device' })).toBeVisible();
  await expect.poll(() => peer.evaluate(async id => (await window.visitRepo.get('visits', id))?.status, id)).toBe('on_site');
  expect(await peer.evaluate(async id => {
    const d = await window.visitDrafts.load(id);
    return [d?.id, d?.visitId, d?.workOrderId, d?.deviceId];
  }, id)).toEqual([id, id, 'wo_0010', 'dev_0010']);
  await page.getByRole('button', { name: 'Open Capture' }).click();
  await expect(page).toHaveURL(/\?case=visit_0010#\/tech\/capture$/);
  await peer.evaluate(async id => {
    const d = (await window.visitDrafts.load(id))!;
    await window.visitDrafts.save({ ...d, rawPhoto: new Blob(['fixture'], { type: 'image/jpeg' }) });
  }, id);
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Check the photo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Case progress' }).locator('[aria-current="step"]')).toHaveText('Check');
  await expect(page.getByRole('list', { name: 'Service history' })).toBeVisible();
  await peer.evaluate(async id => {
    const d = (await window.visitDrafts.load(id))!;
    await window.visitDrafts.save({ ...d, review: { photoCheck: 'OK', privacy: 'CLEAN', findings: [], card: d.card } });
  }, id);
  await page.getByRole('button', { name: 'Review masks' }).click();
  await expect(page).toHaveURL(/#\/tech\/mask$/);
  await peer.evaluate(async id => {
    const d = (await window.visitDrafts.load(id))!;
    await window.visitDrafts.save({ ...d, maskedExport: d.rawPhoto });
  }, id);
  await page.goBack();
  await page.getByRole('button', { name: 'Review export' }).click();
  await expect(page).toHaveURL(/\?case=visit_0010#\/tech\/approve$/);
});

test('a shared case follows its decision and finished visits have no pending action', async ({ page }) => {
  const peer = await peerTab(page);
  await peer.evaluate(async () => {
    const visit = (await window.visitRepo.get('visits', 'visit_hp_0001'))!;
    await window.visitRepo.put('visits', { ...visit, status: 'on_site', completedAt: null, outcome: null });
  });
  await page.goto(caseUrl('C-2284'));
  await expect(page.getByRole('heading', { name: 'Record the visit outcome' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Close' }).click();
  await expect(page).toHaveURL(/#\/tech\/close$/);
  await peer.evaluate(async () => {
    const shared = (await window.visitRepo.get('cases', 'C-2284'))!;
    await window.visitRepo.put('cases', { ...shared, decision: null });
  });
  await page.goBack();
  await page.getByRole('button', { name: 'Open Decision' }).click();
  await expect(page).toHaveURL(/#\/tech\/decision$/);
  await peer.evaluate(async () => {
    const visit = (await window.visitRepo.get('visits', 'visit_hp_0001'))!;
    await window.visitRepo.put('visits', { ...visit, status: 'completed', outcome: 'fixed' });
  });
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Visit completed' })).toBeVisible();
  await expect(checklist(page)).toHaveCount(0);
});

test('arrival at a planned shared case moves the visit on site and a STOP case stays at the decision', async ({ page }) => {
  const peer = await peerTab(page);
  await page.goto(caseUrl('C-2288'));
  await expect(page.getByRole('heading', { name: 'Confirm arrival' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm arrival' }).click();
  await expect.poll(() => peer.evaluate(async () => (await window.visitRepo.get('visits', 'visit_es_0002'))?.status)).toBe('on_site');
  expect(await peer.evaluate(async () => {
    const visit = (await window.visitRepo.get('visits', 'visit_es_0002'))!;
    return (await window.visitRepo.get('workOrders', visit.workOrderId))?.status;
  })).toBe('in_progress');
  await expect(page.getByRole('heading', { name: 'Record the visit outcome' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Close' }).click();
  await expect(page.getByRole('heading', { name: 'Close visit' })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Fixed on first visit' }).check();
  const gasket = page.getByRole('button', { name: /BRV-GSK-58/ });
  if (!(await gasket.textContent())?.includes('from van')) await gasket.click();
  await expect(gasket).toContainText('1 from van · Restock');
  await page.getByRole('button', { name: 'Close visit' }).click();
  await expect(page.getByRole('heading', { name: 'Visit closed' })).toBeVisible();
  await page.goto(caseUrl('C-2291'));
  await expect(page.getByRole('heading', { name: 'Review the service decision' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Case progress' }).locator('[aria-current="step"]')).toHaveText('Decision');
});

for (const width of [1440, 390]) {
  test('second visit retains its device, missing date and history at ' + width, async ({ page }) => {
    const peer = await peerTab(page);
    const deviceCount = await peer.evaluate(async () => {
      const repo = window.visitRepo;
      const order = (await repo.get('workOrders', 'wo_0017'))!;
      const visit = (await repo.get('visits', 'visit_0017'))!;
      const device = (await repo.get('devices', order.deviceId))!;
      await repo.put('devices', { ...device, commissionedAt: null, serviceHistory: device.serviceHistory.filter(event => event.kind !== 'commissioning'), model: 'HX-1200 extended circulation pump with auxiliary monitoring', serialNumber: 'HX1200-24-0012-EXTENDED-NAMEPLATE-SERIES-0017' });
      await repo.put('workOrders', { ...order, assignedTechnicianId: 'tech_01' });
      await repo.put('visits', { ...visit, technicianId: 'tech_01' });
      return (await repo.list('devices')).length;
    });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(caseUrl('visit_0017'));
    await expect(page.getByText('Commissioning date not recorded')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Service history' }).getByRole('listitem').nth(1)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm arrival' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await evidence(page, 'visit-' + width);
      await page.getByRole('button', { name: 'Confirm arrival' }).click();
    await expect(page.getByRole('heading', { name: 'Capture the device' })).toBeVisible();
    expect(await peer.evaluate(async () => ({
      count: (await window.visitRepo.list('devices')).length,
      deviceId: (await window.visitDrafts.load('visit_0017'))?.deviceId,
    }))).toEqual({ count: deviceCount, deviceId: 'dev_0017' });

    await page.goto(caseUrl('visit_unknown'));
    await expect(page.getByText('Visit unavailable')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to Today' })).toBeInViewport({ ratio: 1 });
    await evidence(page, 'unavailable-' + width);
    await page.goto(caseUrl('visit_0011'));
    await expect(page.getByText('Visit unavailable')).toBeVisible();
    await expect(checklist(page)).toHaveCount(0);

    await page.addInitScript(() => {
      if (sessionStorage.getItem('draft-storage-recovered')) return;
      sessionStorage.setItem('draft-storage-recovered', '1');
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...args) {
        if (name === 'redactbay-drafts') throw new DOMException('Storage unavailable', 'SecurityError');
        return open.call(this, name, ...args);
      };
    });
    await page.goto(caseUrl('visit_0017'));
    await expect(page.getByRole('alert')).toContainText('Local draft storage is unavailable');
    await expect(page.getByRole('button', { name: 'Reload visit' })).toBeInViewport({ ratio: 1 });
    await evidence(page, 'error-' + width);
    await page.getByRole('button', { name: 'Reload visit' }).click();
    await expect(page.getByRole('heading', { name: 'Capture the device' })).toBeVisible();
  });
}
