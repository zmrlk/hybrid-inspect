import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { ActiveCaseDraft } from '../../../../../src/domain';
import type { DraftStore } from '../../../../../src/lib/drafts/activeCaseDraft';

let server: ViteDevServer;
let base: string;
const note = 'Synthetic visit: compressor vibration during the evening duty cycle.';
const storePath = '/src/lib/drafts/activeCaseDraft.ts';
const card = { equipment: null, serialNumber: null, symptom: null, workDone: null, nextStep: null, severity: null };

test.setTimeout(90_000);

test.beforeAll(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  base = server.resolvedUrls!.local[0];
});
test.afterAll(async () => { await server?.close(); });

async function seed(page: Page, image: string, symptom: string | null = null) {
  await page.goto(base);
  await page.evaluate(async ({ storePath, image, card, note, symptom }) => {
    const { openDraftStore } = await import(storePath);
    const store: DraftStore = await openDraftStore();
    const now = new Date().toISOString();
    const draft: ActiveCaseDraft = {
      id: 'check-demo', deviceId: null, visitId: null, workOrderId: null, note,
      rawPhoto: await (await fetch(image)).blob(), review: null, masks: [], maskedExport: null,
      card: { ...card, symptom }, site: null, startedAt: now, updatedAt: now,
    };
    await store.save(draft);
    store.close();
  }, { storePath, image, card, note, symptom });
}

function openCheck(page: Page) {
  return page.goto(base + '?case=check-demo#/tech/check');
}

async function approval(page: Page, grant = false) {
  return page.evaluate(async ({ storePath, grant }) => {
    const { openDraftStore } = await import(storePath);
    const store: DraftStore = await openDraftStore();
    if (grant) await store.approve('check-demo');
    const approved = await store.isApproved('check-demo');
    store.close();
    return approved;
  }, { storePath, grant });
}

test('correcting an uncertain SDK nameplate read selects another pack and withdraws consent', async ({ page }, info) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        prompt: async (_: unknown, { responseConstraint }: { responseConstraint: { properties: Record<string, unknown> } }) => {
          const schema = responseConstraint.properties;
          if ('personalData' in schema) return JSON.stringify({ personalData: 'PRESENT', items: [{ kind: 'name_badge', cell: 'left' }] });
          if ('nameplate' in schema) return JSON.stringify({
            nameplate: 'READABLE', manufacturer: 'Tavmelby', model: 'AW-9',
            serialNumber: null, errorCode: 'E07', phoneInFrame: false,
          });
          return JSON.stringify({
            photoCheck: 'OK', privacy: 'CLEAN', findings: [],
            card: { equipment: 'AW-9', serialNumber: null, symptom: 'No pressure', workDone: null, nextStep: null, severity: 'LOW' },
          });
        },
      }),
    } });
  });
  await seed(page, '/demo/images/case-01.png');
  await openCheck(page);
  await expect(page.getByRole('main')).toContainText('On device · ');
  await expect(page.getByText('Serial number missing', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Name · photo left')).toBeVisible();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await expect(page.getByText('0 bytes uploaded', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('source-' + width + '.png'), fullPage: true });
  }
  expect(await approval(page, true)).toBe(true);
  await page.getByRole('region', { name: 'Check results' }).getByRole('button').click();
  await page.getByLabel('Model', { exact: true }).fill('Duo 2');
  await page.getByLabel('Serial number', { exact: true }).fill('BD2-26-1042');
  await page.getByRole('button', { name: 'Save card on this device' }).click();
  await expect(page.getByText('Brevaro · Duo 2 · v1')).toBeVisible();
  expect(await approval(page)).toBe(false);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Check results' }).getByText('BD2-26-1042')).toBeVisible();
  await expect(page.getByText('Brevaro · Duo 2 · v1')).toBeVisible();
  expect(await approval(page, true)).toBe(true);
  await page.getByRole('region', { name: 'Check results' }).getByRole('button').click();
  await page.getByLabel('Serial number', { exact: true }).fill('BD2-26-1043');
  await page.getByRole('button', { name: 'Save card on this device' }).click();
  await expect(page.getByRole('region', { name: 'Check results' }).getByText('BD2-26-1043')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Previous approval withdrawn.');
  expect(await approval(page)).toBe(false);
  await page.getByRole('link', { name: 'Review what leaves →' }).click();
  await expect(page).toHaveURL(/\?case=check-demo#\/tech\/mask$/);
});

test('missing local model permits manual entry without sending the photo or service note', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'LanguageModel', { value: undefined }); });
  await seed(page, '/demo/images/case-01.png');
  let requestBytes = 0;
  const unexpected: string[] = [];
  await page.route('**/*', async route => {
    const request = route.request();
    requestBytes += request.postDataBuffer()?.byteLength ?? 0;
    if (new URL(request.url()).origin !== new URL(base).origin || request.method() !== 'GET' || decodeURIComponent(request.url()).includes(note)) {
      unexpected.push(request.method() + ' ' + new URL(request.url()).pathname);
      return route.abort();
    }
    return route.continue();
  });
  await openCheck(page);
  await expect(page.getByText('Manual mode · No local model')).toBeVisible();
  await page.getByRole('button', { name: 'Fill card manually' }).click();
  await page.getByLabel('Model', { exact: true }).fill('AW-9');
  await page.getByLabel('Serial number', { exact: true }).fill('AW9-26-0007');
  await page.getByRole('button', { name: 'Save card on this device' }).click();
  await expect(page.getByText('Tavmelby · AW-9 · v1')).toBeVisible();
  // The export needs the equipment and the symptom, so the card is completed before masking.
  await expect(page.getByRole('link', { name: 'Review what leaves →' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Fill card manually' }).click();
  await page.getByLabel('Symptom', { exact: true }).fill('No heating');
  await page.getByRole('button', { name: 'Save card on this device' }).click();
  // Without a model the pixel check stands in for the review; personal data is assumed, so masking comes next.
  await expect(page.getByText('Checked without on-device model · Mask any personal data')).toBeVisible();
  await expect(page.getByText('Manual', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Review what leaves →' })).toBeVisible();
  await expect(page.getByText(requestBytes + ' bytes uploaded', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /What to check/ }).click();
  await expect(page.getByRole('heading', { name: 'Documentation' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Documents' })).toContainText('AW-9 service manual');
  expect(unexpected).toEqual([]);
});

for (const width of [390, 1440]) {
  test('blurry original blocks photo export at ' + width + ' px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await seed(page, '/demo/images/case-04.png', 'Pressure drops during the extended circulation cycle. Reference ' + 'HX450'.repeat(40));
    await openCheck(page);
    const retake = page.getByRole('link', { name: 'Retake photo' });
    await expect(page.getByRole('alert')).toContainText('Photo export is blocked');
    await expect(retake).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'Review what leaves →' })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const path = info.outputPath('check-' + width + '.png');
    await page.screenshot({ path, fullPage: true });
    await info.attach('check-' + width, { path, contentType: 'image/png' });
    await retake.click();
    await expect(page).toHaveURL(/\?case=check-demo#\/tech\/capture$/);
  });
}

test('a failed card save retains the previous record and keeps the correction available', async ({ page }) => {
  await seed(page, '/demo/images/case-01.png');
  await openCheck(page);
  await page.getByRole('region', { name: 'Check results' }).getByRole('button').click();
  await page.getByLabel('Model', { exact: true }).fill('AW-9');
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () { throw new DOMException('Storage full', 'QuotaExceededError'); };
  });
  await page.getByRole('button', { name: 'Save card on this device' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Could not save');
  await expect(page.getByLabel('Model', { exact: true })).toHaveValue('AW-9');
  await page.reload();
  await expect(page.getByText('Model missing · Serial number missing')).toBeVisible();
});

test('photo bytes match the consented SDK request body seen by the browser', async ({ page }) => {
  await seed(page, '/demo/images/case-01.png');
  await openCheck(page);
  await expect(page.getByText('0 bytes uploaded', { exact: true })).toBeVisible();
  let bytes = 0;
  await page.route(/googleapis\.com/, async route => {
    if (route.request().url().includes('exchangeDebugToken')) return route.fulfill({ json: { token: 'test-token', ttl: '3600s' } });
    if (!route.request().url().includes(':generateContent')) return route.abort();
    bytes += route.request().postDataBuffer()!.byteLength;
    const review = { photoCheck: 'OK', privacy: 'CLEAN', findings: [], card };
    return route.fulfill({ json: { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(review) }] }, finishReason: 'STOP' }] } });
  });
  const review = (image: string) => page.evaluate(async ({ path, image }) => {
    const { grantCloudReviewConsent, reviewInCloudWithConsent } = await import(path);
    const photo = await (await fetch(image)).blob();
    grantCloudReviewConsent(photo);
    return reviewInCloudWithConsent(photo, 'Synthetic fan noise');
  }, { path: '/src/lib/cloud/review.ts', image });
  await review('/demo/images/case-04.png');
  const otherPhotoBytes = bytes;
  expect(otherPhotoBytes).toBeGreaterThan(0);
  await expect(page.getByText('0 bytes uploaded', { exact: true })).toBeVisible();
  const run = await review('/demo/images/case-01.png');
  const currentPhotoBytes = bytes - otherPhotoBytes;
  expect(currentPhotoBytes).toBeGreaterThan(0);
  expect(run.bytesSent).toBe(currentPhotoBytes);
  await expect(page.getByText(currentPhotoBytes + ' bytes uploaded', { exact: true })).toBeVisible();
});
