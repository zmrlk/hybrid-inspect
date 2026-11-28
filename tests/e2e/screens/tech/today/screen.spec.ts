import { expect, test, type Page } from '@playwright/test';
import type { ActiveCaseDraft, SharedCase, Visit, WorkOrder, Device } from '../../../../../src/domain';
import seed from '../../../../../contracts/examples/case-1-heat-pump-fix-on-site.json' with { type: 'json' };

import espresso from '../../../../../contracts/examples/case-2-espresso-fix-on-site.json' with { type: 'json' };
import pump from '../../../../../contracts/examples/case-3-industrial-pump-stop.json' with { type: 'json' };
import { materialHash } from '../../../../../src/lib/drafts/activeCaseDraft';

test.use({ timezoneId: 'Europe/Warsaw' });
const longModel = 'Aurel AW-9 Variable-Speed Heat Pump with Extended Outdoor Heat Exchanger';
const day = '2026-11-30';
const visit = seed.Visit[0] as Visit;
const order = seed.WorkOrder[0] as WorkOrder;
const device = seed.Device[0] as Device;

async function openToday(page: Page, date = day) {
  await page.clock.setFixedTime(new Date('2026-12-18T06:00:00Z'));
  await page.goto('/?case=previous_case#/tech/today');
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date(date + 'T06:00:00Z'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

async function capture(page: Page, name: string) {
  const file = test.info().outputPath(name + '.png');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: file, animations: 'disabled' });
  await test.info().attach(name, { path: file, contentType: 'image/png' });
}

function plannedVisit() {
  return [
    { c: 'devices', doc: device },
    { c: 'workOrders', doc: { ...order, id: 'wo_test', reportedSymptom: 'Annual service due',
      site: { ...order.site, addressLine: '20 Example Lane', postalCode: '00-001', city: 'Sampleton' } } },
    { c: 'visits', doc: { ...visit, id: 'visit_0010', workOrderId: 'wo_test', status: 'planned', caseIds: [], plannedStart: day + 'T08:00:00Z' } },
  ];
}

// A second tab's repository changes travel on this channel in the local sandbox.
async function addVisits(page: Page) {
  const rows = [
    ...plannedVisit(),
    { c: 'devices', doc: { ...device, id: 'dev_long', model: longModel } },
    { c: 'workOrders', doc: { ...order, id: 'wo_long', deviceId: 'dev_long', reportedSymptom: 'Pressure falls during the overnight heating cycle' } },
    { c: 'visits', doc: { ...visit, id: 'early', workOrderId: 'wo_long', plannedStart: day + 'T06:00:00Z', status: 'on_site', caseIds: ['old_case', 'current_case'] } },
    { c: 'visits', doc: { ...visit, id: 'other', technicianId: 'tech_02', plannedStart: day + 'T05:00:00Z' } },
    { c: 'visits', doc: { ...visit, id: 'next_day', plannedStart: day + 'T23:30:00Z' } },
  ];
  await publish(page, rows);
}

async function publish(page: Page, rows: { c: string; doc: unknown }[]) {
  await page.evaluate(async (rows) => {
    const peer = new BroadcastChannel('redactbay-demo:local');
    const adopted = new Promise<void>((resolve) => {
      peer.onmessage = ({ data }) => { if (data.t === 'state') resolve(); };
    });
    for (const { c, doc } of rows) peer.postMessage({ t: 'put', c, doc });
    peer.postMessage({ t: 'hello' });
    await adopted;
    peer.close();
  }, rows);
}

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Visit schedule' });
const schedule = (page: Page) => page.getByRole('list', { name: 'Visit schedule' }).getByRole('listitem');
const captureTab = (page: Page) => page.getByRole('navigation', { name: 'Technician' }).getByRole('link', { name: /capture/i });
const summary = (page: Page) => page.getByRole('button', { name: /^Sync status/ });

async function refresh(page: Page) {
  await summary(page).click();
  await sheet(page).getByRole('button', { name: 'Refresh schedule' }).click();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
}

for (const width of [390, 1440]) {
  test('assigned visits, long model and Maps at ' + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openToday(page);
    await summary(page).click();
    const sync = sheet(page).locator('dt:has-text("Last local sync") + dd');
    await expect(sheet(page).locator('dt:has-text("Cases waiting to send") + dd')).toHaveText('0');
    await expect(sync).toHaveText('Unconfirmed');
    await addVisits(page);
    await expect(sync).toHaveText(/30 Nov.*07:00/);
    await page.clock.setFixedTime(new Date(day + 'T06:04:00Z'));
    await sheet(page).getByRole('button', { name: 'Refresh schedule' }).click();
    await expect(sheet(page).getByText('07:04', { exact: true })).toBeVisible();
    await expect(sheet(page).getByText('Annual service due')).toBeVisible();
    await expect(sync).toHaveText(/30 Nov.*07:00/);

    const maps = sheet(page).getByRole('link', { name: /^Open in Maps: 20 Example Lane/ });
    await context.route('https://www.google.com/maps/**', (route) => route.fulfill({ body: '' }));
    const opened = page.waitForEvent('popup');
    await maps.click();
    const map = await opened;
    await map.waitForLoadState();
    expect(new URL(map.url()).searchParams.get('query')).toBe('20 Example Lane, 00-001, Sampleton');
    await map.close();
    await sheet(page).getByRole('button', { name: 'Close' }).click();

    const rows = schedule(page);
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText(longModel);
    await expect(rows.first()).toContainText('In progress');
    await expect(rows.first()).toContainText('07:00');
    await expect(rows.last()).toContainText('09:00');
    await expect(captureTab(page)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await capture(page, 'today-' + width);
    await rows.first().getByRole('link').click();
    await expect(page).toHaveURL(/\?case=current_case#\/tech\/case$/);
  });

  test('unavailable draft storage keeps the schedule usable at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', {
        get() { throw new DOMException('Storage unavailable', 'SecurityError'); },
      });
    });
    await openToday(page);
    await addVisits(page);
    await refresh(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    const current = page.getByRole('region', { name: 'Current case current_case' });
    await expect(current.getByText(longModel)).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Pending case count unavailable')).toBeInViewport({ ratio: 1 });
    await expect(current.getByRole('link', { name: /^Open / })).toBeInViewport({ ratio: 1 });
    await expect(captureTab(page)).toBeInViewport({ ratio: 1 });
    await capture(page, 'storage-error-' + width);
  });

  test('empty offline day keeps New case at ' + width, async ({ page, context }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openToday(page, '2026-12-06');
    await expect(page.getByText('No visits scheduled today')).toBeVisible();
    await context.setOffline(true);
    await expect(summary(page)).toContainText('Offline');
    await expect(captureTab(page)).toBeInViewport({ ratio: 1 });
    await capture(page, 'offline-' + width);
    await captureTab(page).click();
    await expect(page).toHaveURL(/\?case=[\da-f-]{36}#\/tech\/capture$/);
  });
}

test('planned visit without a case opens by visit id', async ({ page }) => {
  await openToday(page);
  await publish(page, plannedVisit());
  await refresh(page);
  await schedule(page).first().getByRole('link').click();
  await expect(page).toHaveURL(/\?case=visit_0010#\/tech\/case$/);
});

const fixtureDay = '2026-12-14';

async function prototypeDay(page: Page, worst: boolean) {
  const scenarios = [seed, espresso, pump, pump];
  const models = ['AW-9', 'Duo 2', 'HX-850', 'HX-1200 Mk II'];
  const times = ['07:30', '09:00', '09:15', '11:00'];
  const ids = ['C-2284', 'C-2288', 'C-2291', 'C-2290'];
  const rows = scenarios.flatMap((example, i) => {
    const deviceId = 'fixture_device_' + i;
    const workOrderId = 'fixture_order_' + i;
    const visitId = 'fixture_visit_' + i;
    const model = worst && !i ? 'Halvorn HX-1200 Mk II Variable-Speed Dual-Seal' : models[i];
    const symptom = i ? example.WorkOrder[0].reportedSymptom : worst
      ? 'Pressure swing; glare on plate ID_REF_99887766554433221100' : 'E-HP stop after 20 min; fins blocked';
    const record = structuredClone(example.SharedCase[0]) as SharedCase;
    Object.assign(record, { id: ids[i], technicianId: visit.technicianId, workOrderId, visitId, deviceId });
    if (record.decision) {
      record.decision.origin = 'demo_fixture';
      if (i === 1) record.decision.partsAvailability[0].name = 'Gasket';
      if (i === 3) {
        record.decision.kind = 'collect_evidence';
        record.decision.missingEvidence = worst ? ['nameplate_photo'] : [];
      }
    }
    if (!i) Object.assign(record.payload.card, { nextStep: 'Clean outdoor coil and check fan', symptom });
    return [
      { c: 'devices', doc: { ...example.Device[0], id: deviceId, model,
        ...(i === 3 ? { serialNumber: 'Unreadable', serialOnWarrantyCard: null } : {}),
        ...(worst && !i ? { serialNumber: 'HX850-26-0168', serialOnWarrantyCard: 'HX850-26-0186' } : {}),
      } },
      { c: 'workOrders', doc: { ...example.WorkOrder[0], id: workOrderId, deviceId, assignedTechnicianId: visit.technicianId, reportedSymptom: symptom } },
      { c: 'visits', doc: { ...visit, id: visitId, workOrderId, caseIds: [ids[i]], plannedStart: fixtureDay + 'T' + times[i] + ':00Z',
        status: i ? 'planned' : 'on_site', outcome: null, completedAt: null } },
      { c: 'cases', doc: record },
    ];
  });
  await publish(page, [...rows, { c: 'technicians', doc: { ...seed.Technician[0], displayName: 'Sam Rivera' } }]);
  await refresh(page);
}

async function queueTwoDrafts(page: Page) {
  const draft: ActiveCaseDraft = {
    id: 'queued_1', visitId: null, deviceId: null, workOrderId: null, rawPhoto: null, note: '', masks: [],
    review: null, maskedExport: null, card: seed.SharedCase[0].payload.card as ActiveCaseDraft['card'],
    site: null, startedAt: fixtureDay, updatedAt: fixtureDay,
  };
  const hash = await materialHash(draft);
  await page.evaluate(async ({ draft, hash }) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('redactbay-drafts', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('activeCaseDrafts', 'readwrite');
      for (const id of ['queued_1', 'queued_2']) tx.objectStore('activeCaseDrafts').put({ draft: { ...draft, id }, material: hash, approvedMaterial: hash }, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const channel = new BroadcastChannel('redactbay-drafts:changes');
    channel.postMessage('changed');
    channel.close();
  }, { draft, hash });
}

for (const variant of ['T01', 'W01', 'D01']) {
  test(variant + ' opens the selected case with the four synthetic visits', async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: variant === 'W01' ? 1052 : 950 });
    await page.emulateMedia({ colorScheme: variant === 'D01' ? 'dark' : 'light', reducedMotion: 'reduce' });
    await openToday(page, fixtureDay);
    await prototypeDay(page, variant === 'W01');
    await expect(schedule(page)).toHaveCount(4);
    const current = page.getByRole('region', { name: 'Current case C-2284' });
    const brief = page.getByRole('region', { name: 'Day brief' });
    if (variant === 'W01') {
      await queueTwoDrafts(page);
      await context.setOffline(true);
      await expect(summary(page)).toContainText('Offline · 2 waiting');
      await expect(current.getByText('S/N MISMATCH')).toBeVisible();
      await expect(brief).toContainText('needs a readable serial photo.');
      await expect(page.getByText('C-2290 · Missing photo')).toBeVisible();
    } else {
      await expect(summary(page)).toContainText('4 visits · Synced');
      await expect(brief).toContainText('Gasket BRV-GSK-58 (2 in van) ready for 10:00.');
      await expect(page.getByText('C-2290 · Missing photo')).toHaveCount(0);
    }
    await expect(brief).toContainText('Demo fixture');
    await expect(current.getByRole('link', { name: /^Open / })).toBeInViewport({ ratio: 1 });
    await expect(captureTab(page)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await capture(page, variant + '-390');
    if (variant === 'W01') {
      await page.getByRole('link', { name: /Retake/ }).click();
      await expect(page).toHaveURL(/case=C-2290#\/tech\/capture$/);
    } else {
      await current.getByRole('link', { name: 'Leaves' }).click();
      await expect(page).toHaveURL(/case=C-2284#\/tech\/approve$/);
    }
  });
}
