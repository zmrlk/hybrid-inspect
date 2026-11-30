import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { ActiveCaseDraft, SharedCase } from '../../../src/domain';

// The real gateway runs (no `?demo=fixture`). Gemini Nano is replaced in the page and the cloud model
// at the HTTP boundary, so the test sees exactly what leaves the browser.
let server: ViteDevServer;
let url: string;
const contextModule = '/src/app/context.svelte.ts';
const maskModule = '/src/lib/privacy/payload.ts';
const caseId = 'case_approved_version';
const rawNote = 'RAW-NOTE-MARKER local only';
const oldWork = 'Visual inspection before the change';
const newWork = 'Rinsed the outdoor coil';
const symptom = 'Outdoor fins blocked by leaves, delta T 11.2 K.';

// LIVE_DECISION=1 uses the project from .env.local (App Check debug token on localhost) and the real cloud model.
const live = process.env.LIVE_DECISION === '1';

test.beforeAll(async () => {
  if (!live) {
    // A synthetic project without App Check or sign-in: the only cloud traffic is the AI request below.
    Object.assign(process.env, {
      VITE_FIREBASE_API_KEY: 'test-key', VITE_FIREBASE_AUTH_DOMAIN: 'test.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'test-project', VITE_FIREBASE_APP_ID: '1:1:web:test',
    });
  }
  server = await createServer({
    envDir: live ? undefined : mkdtempSync(join(tmpdir(), 'approved-version-env-')),
    cacheDir: '.vite/approved-version-tests', server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await server.listen();
  url = server.resolvedUrls!.local[0].replace('127.0.0.1', 'localhost');
});
test.afterAll(async () => { await server?.close(); });

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** Cloud answer in the Gemini REST shape: the catalogue action of the AW-9 pack, cited from its own source. */
const MODEL_ANSWER = {
  kind: 'fix_on_site', fieldActionId: 'fa_aw9_clean_hx', summary: 'Clean the outdoor heat exchanger.',
  citations: [], missingEvidence: [],
  warranty: { status: 'NEEDS_REVIEW', reason: 'Seasonal cleaning is maintenance.', docId: null, pdfPage: null, quote: null },
};

async function intercept(page: Page) {
  const aiBodies: string[] = [];
  const other: string[] = [];
  await page.route(/^https?:/, async route => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin === new URL(url).origin && request.method() === 'GET') return route.continue();
    if (target.hostname === 'firebasevertexai.googleapis.com' && target.pathname.endsWith(':generateContent')) {
      aiBodies.push(request.postData() ?? '');
      if (live) return route.continue();
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(MODEL_ANSWER) }] }, finishReason: 'STOP' }],
      }) });
    }
    other.push(request.method() + ' ' + target.host + target.pathname);
    return live && target.hostname.endsWith('.googleapis.com') ? route.continue() : route.abort();
  });
  return { aiBodies, other };
}

async function seed(page: Page) {
  await page.goto(url + '?case=' + caseId);
  await page.evaluate(async ({ caseId, contextModule, maskModule, rawNote, oldWork, symptom }) => {
    const card = { equipment: 'Tavmelby AW-9 outdoor heat pump', symptom, serialNumber: 'AW9-25-1182', workDone: oldWork, nextStep: null, severity: 'LOW' as const };
    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        async prompt(_: unknown, options: { responseConstraint: { properties: Record<string, unknown> } }) {
          const fields = options.responseConstraint.properties;
          if ('personalData' in fields) return JSON.stringify({ personalData: 'NONE', items: [] });
          if ('equipment' in fields && !('photoCheck' in fields)) return JSON.stringify({ equipment: 'EQUIPMENT_VISIBLE' });
          return JSON.stringify({ photoCheck: 'OK', privacy: 'CLEAN', findings: [], card });
        },
      }),
    } });
    const { useApp } = await import(contextModule);
    const { maskForCloud } = await import(maskModule);
    const rawPhoto = await (await fetch('/demo/heat-pump/images/hp-01.png')).blob();
    const masks = [{ x: 774, y: 86, width: 114, height: 176 }, { x: 200, y: 288, width: 215, height: 123 }];
    const now = new Date().toISOString();
    const draft: ActiveCaseDraft = {
      id: caseId, visitId: 'visit_hp_0001', workOrderId: 'wo_hp_0001', deviceId: 'dev_hp_0001',
      rawPhoto, maskedExport: await maskForCloud(rawPhoto, masks), masks, note: rawNote, card,
      review: { photoCheck: 'OK', privacy: 'PERSONAL_DATA', card, findings: [
        { kind: 'face', cell: 'top-right', description: 'Face in the window' },
        { kind: 'phone_number', cell: 'left', description: 'Phone on a note' },
      ] },
      site: null, startedAt: now, updatedAt: now,
    };
    await useApp().drafts.save(draft);
    location.hash = '#/tech/approve';
  }, { caseId, contextModule, maskModule, rawNote, oldWork, symptom });
}

const approve = (page: Page) => page.getByRole('button', { name: /^(Re-)?approve export$/i });

test('AI request and shared case carry the same approved version; the old version and raw note never leave', async ({ page }) => {
  const { aiBodies, other } = await intercept(page);
  await seed(page);
  await expect(approve(page)).toBeEnabled();
  const before = await page.locator('article.approval').getAttribute('data-version');

  // The draft changes after the preview was shown: the old version must never be sent anywhere.
  const send = page.getByRole('button', { name: 'Send export' });
  await approve(page).click();
  await expect(send).toBeEnabled();
  await page.getByLabel('Work done').fill(newWork);
  await expect(send).toBeDisabled();
  expect(aiBodies).toHaveLength(0);
  await approve(page).click();
  await expect(send).toBeEnabled();
  await page.getByText('Approved case data', { exact: true }).click();
  const previewed: SharedCase = JSON.parse(await page.locator('.approval details pre').innerText());
  expect(previewed.payload.card.workDone).toBe(newWork);
  await send.click();
  // A live cloud decision reads the manufacturer PDFs and can take far longer than the default wait.
  await expect(page).toHaveURL(/#\/tech\/decision$/, { timeout: live ? 90_000 : 5_000 });
  if (live) {
    const shared: SharedCase = await page.evaluate(async ({ contextModule, caseId }) => {
      const { useApp } = await import(contextModule);
      return useApp().repo.get('cases', caseId);
    }, { contextModule, caseId });
    const { origin, ms, bytesSent, kind, fieldActionId } = shared.decision!;
    await test.info().attach('live-decision', { body: JSON.stringify({ origin, ms, bytesSent, kind, fieldActionId, aiRequests: aiBodies.length }), contentType: 'application/json' });
    console.log('live decision', { origin, ms, bytesSent, kind, fieldActionId, aiRequests: aiBodies.length });
    await page.screenshot({ path: test.info().outputPath('live-decision.png'), fullPage: true });
    expect(origin).toBe('in_cloud');
    return;
  }
  await expect(page.getByText(/In the cloud · (<0\.1|\d+\.\d) s · \d+ KB/)).toBeVisible();

  const saved: SharedCase = await page.evaluate(async ({ contextModule, caseId }) => {
    const { useApp } = await import(contextModule);
    return useApp().repo.get('cases', caseId);
  }, { contextModule, caseId });
  expect(saved.payload).toEqual(previewed.payload);
  expect(saved.payload.version).not.toBe(before);
  expect(saved.payload.card.workDone).toBe(newWork);
  expect(saved.decision).toMatchObject({ origin: 'in_cloud', fieldActionId: 'fa_aw9_clean_hx' });
  expect(saved.decision!.bytesSent).toBeGreaterThan(0);

  expect(aiBodies).toHaveLength(1);
  const body = JSON.parse(aiBodies[0]) as { contents: { parts: { text?: string; inlineData?: { mimeType: string; data: string } }[] }[] };
  const parts = body.contents[0].parts;
  const prompt = parts[0].text!;
  expect(prompt).toContain(JSON.stringify(saved.payload.card));
  const image = parts.find(p => p.inlineData?.mimeType.startsWith('image/'))!.inlineData!;
  expect(sha256(Buffer.from(image.data, 'base64'))).toBe(saved.payload.imageSha256);

  const raw = await page.evaluate(async () => {
    const bytes = new Uint8Array(await (await fetch('/demo/heat-pump/images/hp-01.png')).arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary).slice(0, 4096);
  });
  for (const leaked of [rawNote, oldWork, raw]) expect(aiBodies[0]).not.toContain(leaked);
  expect(JSON.stringify(saved)).not.toContain(rawNote);
  // Besides the AI request only config reads leave the app's origin; the manufacturer library is same-origin.
  expect(other.filter(r => !/firebase(installations|remoteconfig)\.googleapis\.com/.test(r))).toEqual([]);
});
