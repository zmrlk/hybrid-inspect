import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { ActiveCaseDraft } from '../../../../../src/domain';
import type { DraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';

let server: ViteDevServer;
let base: string;
const storePath = '/src/lib/drafts/activeCaseDraft.ts';
const photo = '/demo/heat-pump/images/hp-01.png';

test.setTimeout(90_000);

test.beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  base = server.resolvedUrls!.local[0];
});
test.afterAll(async () => { await server?.close(); });

async function seed(page: Page, card: Record<string, string | null>) {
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
  }, { storePath, photo, card });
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

for (const width of [390, 1440]) {
  test('fault from the display code, manual page and serial added later at ' + width + ' px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => {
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
                nameplate: 'READABLE', manufacturer: 'Tavmelby', model: 'AW-9', serialNumber: plates > 1 ? 'AW9-25-1182' : null,
                errorCode: plates > 1 ? null : 'E-HP', phoneInFrame: false, cell: 'center',
              });
            }
            if ('ok' in schema) return JSON.stringify({ ok: true });
            return JSON.stringify({
              photoCheck: 'OK', privacy: 'CLEAN', findings: [],
              card: { equipment: 'AW-9', serialNumber: null, symptom: 'Unit stops after 20 minutes', workDone: null, nextStep: null, severity: 'MEDIUM' },
            });
          },
        }),
      } });
    });
    await seed(page, {});
    const leaks = await guardRequests(page);
    await page.goto(base + '?case=identify-demo#/tech/check');

    const fault = page.getByRole('region', { name: 'Likely fault' });
    await expect(fault).toContainText('Clean outdoor heat exchanger and check fan');
    await expect(fault).toContainText('From fault code E-HP');
    await expect(fault).toContainText('p. 14');
    await expect(fault.getByRole('link', { name: 'What to check →' })).toHaveAttribute('href', '#/tech/docs');
    await expect(page.getByRole('region', { name: 'Serial number · to add' })).toBeVisible();
    await page.screenshot({ fullPage: true, path: info.outputPath('check-' + width + '.png') });

    await fault.getByRole('button', { name: 'Use this fault' }).click();
    await expect(fault).toContainText('Manual');

    const plate = await (await page.request.get(base.replace(/\/$/, '') + photo)).body();
    await page.getByLabel('Nameplate photo').setInputFiles({ name: 'nameplate.png', mimeType: 'image/png', buffer: plate });
    await expect(page.getByText('Serial AW9-25-1182 added. Warranty is checked again in Decision.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Serial number · to add' })).toHaveCount(0);
    await expect(page.getByText('AW-9 · AW9-25-1182')).toBeVisible();
    await expect(fault).toContainText('Clean outdoor heat exchanger and check fan');
    await page.screenshot({ fullPage: true, path: info.outputPath('serial-' + width + '.png') });
    expect(leaks).toEqual([]);
  });
}

test('without Gemini Nano the device and the fault are picked from the pack', async ({ page }, info) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'LanguageModel', { value: undefined }); });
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
