import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { ActiveCaseDraft } from '../../../../../src/domain';
import type { DraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';

let server: ViteDevServer;
let base: string;
const storePath = '/src/lib/drafts/activeCaseDraft.ts';
const photo = '/demo/heat-pump/images/hp-01.png';
const devices = [
  { name: 'heat pump AW-9', photo, manufacturer: 'Tavmelby', model: 'AW-9', serial: 'AW9-25-1182', code: 'E-HP', fault: 'Clean outdoor heat exchanger and check fan', page: 'p. 14' },
  { name: 'washer WV-7', photo: '/demo/washer/images/wv-01.png', manufacturer: 'Velqorvex', model: 'WV-7', serial: 'WV7-25-04417', code: 'E21', fault: 'Empty the drum and clean the drain filter', page: 'p. 14' },
];

test.setTimeout(90_000);

test.beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  base = server.resolvedUrls!.local[0];
});
test.afterAll(async () => { await server?.close(); });

async function seed(page: Page, card: Record<string, string | null>, image = photo) {
  await page.goto(base);
  await page.evaluate(async ({ storePath, photo, card }) => {
    const { openDraftStore } = await import(storePath);
    const store: DraftStore = await openDraftStore();
    const now = new Date().toISOString();
    const draft: ActiveCaseDraft = {
      id: 'identify-demo', deviceId: null, visitId: null, workOrderId: null, note: 'Synthetic visit.',
      rawPhoto: await (await fetch(photo)).blob(), review: null, masks: [], maskedExport: null,
      card: { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null, ...card },
      site: null, startedAt: now, updatedAt: now,
    };
    await store.save(draft);
    store.close();
  }, { storePath, photo: image, card });
}

/** Any request leaving the dev server, or carrying image data, is recorded and blocked. */
async function guardRequests(page: Page) {
  const leaks: string[] = [];
  await page.route('**/*', async route => {
    const request = route.request();
    if (new URL(request.url()).origin !== new URL(base).origin || request.method() !== 'GET' || (request.postData() ?? '').includes('inlineData')) {
      leaks.push(request.method() + ' ' + request.url());
      return route.abort();
    }
    return route.continue();
  });
  return leaks;
}

for (const device of devices) for (const width of [390, 1440]) {
  test(device.name + ': fault from the display code, manual page and serial added later at ' + width + ' px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript((device) => {
      let plates = 0;
      Object.defineProperty(window, 'LanguageModel', { configurable: true, value: {
        availability: async () => 'available',
        create: async () => ({
          destroy() {},
          prompt: async (_: unknown, { responseConstraint }: { responseConstraint: { properties: Record<string, unknown> } }) => {
            const schema = responseConstraint.properties;
            if ('personalData' in schema) return JSON.stringify({ personalData: 'NONE', items: [] });
            if ('actionId' in schema) return JSON.stringify({ actionId: 'NONE', confidence: 'POSSIBLE' });
            if ('nameplate' in schema) {
              plates += 1;
              return JSON.stringify({
                nameplate: 'READABLE', manufacturer: device.manufacturer, model: device.model, serialNumber: plates > 1 ? 'S/N ' + device.serial : null,
                errorCode: plates > 1 ? null : device.code, phoneInFrame: false, cell: 'center',
              });
            }
            if ('ok' in schema) return JSON.stringify({ ok: true });
            return JSON.stringify({
              photoCheck: 'OK', privacy: 'CLEAN', findings: [],
              card: { equipment: device.model, serialNumber: null, symptom: 'Stops during the cycle', workDone: null, nextStep: null, severity: 'MEDIUM' },
            });
          },
        }),
      } });
    }, device);
    await seed(page, {}, device.photo);
    const leaks = await guardRequests(page);
    await page.goto(base + '?case=identify-demo#/tech/check');

    const fault = page.getByRole('region', { name: 'Likely fault' });
    await expect(fault).toContainText(device.fault);
    await expect(fault).toContainText('From fault code ' + device.code);
    await expect(fault).toContainText(device.page);
    await expect(fault.getByRole('link', { name: 'What to check →' })).toHaveAttribute('href', '#/tech/docs');
    await expect(page.getByRole('region', { name: 'Serial number · to add' })).toBeVisible();
    await page.screenshot({ fullPage: true, path: info.outputPath('check-' + device.model + '-' + width + '.png') });

    await fault.getByRole('button', { name: 'Use this fault' }).click();
    await expect(fault).toContainText('Manual');

    const plate = await (await page.request.get(base.replace(/\/$/, '') + device.photo)).body();
    await page.getByLabel('Nameplate photo').setInputFiles({ name: 'nameplate.png', mimeType: 'image/png', buffer: plate });
    await expect(page.getByText('Serial ' + device.serial + ' added. Warranty is checked again in Decision.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Serial number · to add' })).toHaveCount(0);
    await expect(page.getByText(device.model + ' · ' + device.serial)).toBeVisible();
    await expect(fault).toContainText(device.fault);
    await page.screenshot({ fullPage: true, path: info.outputPath('serial-' + device.model + '-' + width + '.png') });
    expect(leaks).toEqual([]);
  });
}

async function manualMode(page: Page) {
  await page.addInitScript(() => { Object.defineProperty(window, 'LanguageModel', { value: undefined }); });
}

test('without Gemini Nano the device and the fault are picked from the pack', async ({ page }, info) => {
  await manualMode(page);
  await seed(page, {});
  const leaks = await guardRequests(page);
  await page.goto(base + '?case=identify-demo#/tech/check');
  await expect(page.getByText('Manual mode · No local model')).toBeVisible();
  await page.getByRole('radio', { name: /AW-9/ }).check();
  const fault = page.getByRole('region', { name: 'Likely fault' });
  await fault.getByRole('radio', { name: /Clean outdoor heat exchanger/ }).check();
  await expect(fault).toContainText('p. 14');
  await expect(fault).toContainText('Manual');
  await expect(fault.getByRole('link', { name: 'What to check →' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Serial number · to add' })).toContainText('Enter serial');
  await expect(page.getByLabel('Nameplate photo')).toHaveCount(0);
  await page.screenshot({ fullPage: true, path: info.outputPath('manual.png') });
  expect(leaks).toEqual([]);
});

test('an out-of-range citation disappears from Identify and Documentation, including a previously chosen fault', async ({ page }) => {
  await manualMode(page);
  await seed(page, { equipment: 'AW-9', symptom: 'E-HP', nextStep: devices[0].fault });
  await page.goto(base + '?case=identify-demo#/tech/check');
  const fault = page.getByRole('region', { name: 'Likely fault' });
  await expect(fault.getByRole('link', { name: /p\. 14/ })).toBeVisible();
  await page.evaluate(async path => {
    const { useApp } = await import(path);
    const { repo } = useApp();
    const action = await repo.get('fieldActions', 'fa_aw9_clean_hx');
    await repo.put('fieldActions', { ...action, source: { ...action.source, pdfPage: 900 } });
  }, '/src/app/context.svelte.ts');
  await expect(fault.getByText('No approved field action for this model.', { exact: false })).toBeVisible();
  await expect(fault.getByText(devices[0].fault)).toHaveCount(0);
  await expect(page.locator('a[href*="#page=900"]')).toHaveCount(0);
  await fault.getByRole('link', { name: 'What to check →' }).click();
  await expect(page.getByRole('heading', { name: 'What to do' })).toBeVisible();
  await expect(page.getByText(devices[0].fault)).toHaveCount(0);
  await expect(page.locator('a[href*="#page=900"]')).toHaveCount(0);
});

test('the assigned heat pump and the recognized washer keep both stop rules until identity is confirmed', async ({ page }, info) => {
  await manualMode(page);
  await seed(page, { equipment: 'WV-7', symptom: 'E51' });
  await page.goto(base + '?case=identify-demo#/tech/today');
  await page.evaluate(async path => {
    const { useApp } = await import(path);
    const app = useApp();
    const order = await app.repo.get('workOrders', 'wo_hp_0001');
    await app.repo.put('workOrders', { ...order, reportedSymptom: 'Safety switch bypass' });
    const draft = await app.drafts.load('identify-demo');
    await app.drafts.save({ ...draft, workOrderId: order.id, visitId: order.visitIds[0], deviceId: order.deviceId });
    location.hash = '/tech/check';
  }, '/src/app/context.svelte.ts');
  const conflict = page.getByText(/Conflicting device models \(AW-9 \/ WV-7\)/);
  await expect(conflict).toBeVisible();
  await page.getByRole('link', { name: 'What to check →' }).click();
  await expect(conflict).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bypassed safety switch' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Water near live parts' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What to do' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ask the manual' })).toHaveCount(0);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ fullPage: true, path: info.outputPath('model-conflict-' + width + '.png') });
  }
});
