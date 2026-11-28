import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import type { ActiveCaseDraft } from '../../../../../src/domain';
import type { PhotoCheck } from '../../../../../src/lib/contracts';
import type * as DraftApi from '../../../../../src/lib/drafts/activeCaseDraft';

declare global {
  interface Window {
    maskTestStore: typeof DraftApi;
    reviewedMaskPixels?: number[];
    originalControlPixel?: number;
  }
}

let storeScript: string;
test.beforeAll(async () => {
  // Seed and inspect the production page through the public draft API, independent of the IndexedDB layout.
  const bundle = await build({ configFile: false, logLevel: 'silent', build: {
    write: false, lib: { entry: 'src/lib/drafts/activeCaseDraft.ts', name: 'maskTestStore', formats: ['iife'] },
  } });
  const output = Array.isArray(bundle) ? bundle[0] : bundle;
  if (!('output' in output) || output.output[0].type !== 'chunk') throw new Error('Draft API bundle missing');
  storeScript = output.output[0].code;
});

async function openCase(page: Page, quality: PhotoCheck = 'OK', response: 'clean' | 'finding' | 'unavailable' | 'failing' = 'clean') {
  await page.goto('/?case=mask-test#/');
  await page.addScriptTag({ content: storeScript });
  await page.evaluate(async ({ quality, response }) => {
    const synthetic = await createImageBitmap(await (await fetch('/demo/images/case-01.png')).blob());
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(synthetic, 0, 0, 480, 320);
    synthetic.close();
    window.originalControlPixel = ctx.getImageData(240, 160, 1, 1).data[0];
    ctx.fillStyle = 'white';
    for (const x of [80, 400]) ctx.fillRect(x - 18, 42, 36, 24);
    const photo = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    const card = { equipment: 'Halvorn HX-450 circulation pump with extended intake manifold and auxiliary pressure sensor',
      serialNumber: null, symptom: 'Pressure varies', workDone: null, nextStep: null, severity: null };
    const draft: ActiveCaseDraft = {
      id: 'mask-test', rawPhoto: photo, note: '', masks: [], maskedExport: null, card, site: null,
      workOrderId: null, visitId: null, deviceId: null, startedAt: '2026-01-01', updatedAt: '2026-01-01',
      review: { photoCheck: quality, privacy: 'PERSONAL_DATA', findings: [
        { kind: 'name_badge', cell: 'top-left', description: 'service badge beside the pressure gauge' },
        { kind: 'phone_number', cell: 'top-right', description: 'contact label on the intake assembly' },
      ], card },
    };
    const store = await window.maskTestStore.openDraftStore();
    await store.save(draft);
    store.close();

    Object.defineProperty(window, 'LanguageModel', { configurable: true, value: response === 'unavailable' ? undefined : {
      availability: async () => 'available',
      create: async () => ({
        destroy() {},
        async prompt(messages: { content: { type: string; value: ImageBitmap }[] }[], options: { responseConstraint: { properties: Record<string, unknown> } }) {
          if (response === 'failing') throw new Error('The on-device model stopped.');
          const fields = options.responseConstraint.properties;
          if ('personalData' in fields) return JSON.stringify(response === 'finding'
            ? { personalData: 'PRESENT', items: [{ kind: 'email', cell: 'bottom-left' }] }
            : { personalData: 'NONE', items: [] });
          if ('equipment' in fields) return JSON.stringify({ equipment: 'EQUIPMENT_VISIBLE' });
          const reviewed = messages.flatMap((m) => m.content).find((part) => part.type === 'image')!.value;
          ctx.drawImage(reviewed, 0, 0);
          window.reviewedMaskPixels = [[80, 54], [400, 54], [240, 160]].map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0]);
          return JSON.stringify({ photoCheck: 'OK', privacy: 'CLEAN', findings: [], card });
        },
      }),
    } });
    location.hash = '/tech/mask';
  }, { quality, response });
  await expect(page.getByRole('button', { name: 'Mask suggested areas' })).toBeEnabled();
}

async function readExport(page: Page) {
  return page.evaluate(async () => {
    const store = await window.maskTestStore.openDraftStore();
    const draft = (await store.load('mask-test'))!;
    const approved = await store.isApproved('mask-test');
    store.close();
    const preview = document.querySelector<HTMLImageElement>('img[alt="Masked JPEG for review"]');
    const jpeg = draft.maskedExport;
    const bytes = async (blob: Blob) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())));
    return { approved, masks: draft.masks, originalQuality: draft.review?.photoCheck,
      stored: jpeg && await bytes(jpeg), preview: preview && await bytes(await (await fetch(preview.src)).blob()) };
  });
}

test('two preview rectangles cover the same markers in the checked and stored JPEG; an edit revokes the export', async ({ page }) => {
  await openCase(page);
  const outbound: string[] = [];
  await page.route(/^https?:/, (route) => {
    const request = route.request();
    if (request.method() !== 'GET' || new URL(request.url()).origin !== new URL(page.url()).origin) {
      outbound.push(request.method() + ' ' + new URL(request.url()).origin);
      return route.abort();
    }
    return route.continue();
  });
  await page.getByRole('button', { name: 'Mask suggested areas' }).click();
  const boxes = page.locator('svg[aria-label="Mask selection"] rect.mask');
  await expect(boxes).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo last mask' }).click();
  await expect(boxes).toHaveCount(1);
  const surface = (await page.getByRole('img', { name: 'Mask selection' }).boundingBox())!;
  const at = (x: number, y: number) => page.mouse.move(surface.x + x * surface.width, surface.y + y * surface.height);
  await at(0.74, 0.05);
  await page.mouse.down();
  await at(0.94, 0.3);
  await page.mouse.up();
  await expect(boxes).toHaveCount(2);
  const previewBoxes = await boxes.evaluateAll((rects) => rects.map((r) => Object.fromEntries(
    ['x', 'y', 'width', 'height'].map((k) => [k, Number(r.getAttribute(k))]))));
  await page.getByRole('button', { name: 'Check masked export' }).click();
  await expect(page.getByRole('link', { name: 'Continue to approval' })).toHaveAttribute('href', '#/tech/approve');
  const saved = await readExport(page);
  expect(saved.masks).toEqual(previewBoxes);
  expect(outbound).toEqual([]);
  expect(saved.stored).not.toBeNull();
  expect(saved.preview).toEqual(saved.stored);
  const pixels = await page.evaluate(() => ({ reviewed: window.reviewedMaskPixels!, control: window.originalControlPixel! }));
  expect(pixels.reviewed.slice(0, 2)).toEqual([17, 17]);
  expect(Math.abs(pixels.reviewed[2] - pixels.control)).toBeLessThanOrEqual(8);
  await page.evaluate(async () => {
    const store = await window.maskTestStore.openDraftStore();
    await store.approve('mask-test');
    store.close();
  });
  expect((await readExport(page)).approved).toBe(true);
  await page.getByRole('button', { name: 'Edit masks' }).click();
  await expect(boxes).toHaveCount(2);
  expect(await readExport(page)).toMatchObject({ stored: null, approved: false });
  await page.reload();
  await expect(boxes).toHaveCount(2);
});

test('a clean recheck cannot clear a blurry original', async ({ page }) => {
  await openCase(page, 'BLURRY');
  await page.getByRole('button', { name: 'Mask suggested areas' }).click();
  await page.getByRole('button', { name: 'Check masked export' }).click();
  await expect(page.getByText('No personal details reported in the last check.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Retake photo' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue to approval' })).toHaveCount(0);
  expect(await readExport(page)).toMatchObject({ stored: null, originalQuality: 'BLURRY' });
});

test('a remaining finding identifies the next area to mask', async ({ page }) => {
  await openCase(page, 'OK', 'finding');
  await page.getByRole('button', { name: 'Check masked export' }).click();
  await expect(page.getByText('email · bottom-left')).toBeVisible();
  expect((await readExport(page)).stored).toBeNull();
  await page.getByRole('button', { name: 'Edit masks' }).click();
  await page.getByRole('button', { name: 'Mask suggested areas' }).click();
  await expect.poll(async () => (await readExport(page)).masks).toEqual([{ x: 0, y: 213, width: 160, height: 107 }]);
});

test('an edit from another view cannot be overwritten by this screen', async ({ page }) => {
  await openCase(page);
  await page.evaluate(async () => {
    const store = await window.maskTestStore.openDraftStore();
    const current = (await store.load('mask-test'))!;
    await store.save({ ...current, note: 'Updated in capture', updatedAt: new Date().toISOString() });
    store.close();
  });
  await page.getByRole('button', { name: 'Mask suggested areas' }).click();
  await expect(page.getByRole('alert')).toContainText('This draft changed');
  await expect(page.getByRole('button', { name: 'Check masked export' })).toBeDisabled();
  expect((await readExport(page)).masks).toHaveLength(0);
});

for (const width of [1440, 390]) {
  test('local model failure keeps the action visible at ' + width + 'px', async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await openCase(page, 'OK', 'failing');
    await page.getByRole('button', { name: 'Mask suggested areas' }).click();
    await page.getByRole('button', { name: 'Check masked export' }).click();
    await expect(page.getByText('On-device check failed')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Continue to approval' })).toHaveCount(0);
    const action = page.getByRole('button', { name: 'Recheck export' });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(action).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await info.attach('mask-error-' + width, { body: await page.screenshot({
      path: process.env.MASK_EVIDENCE_DIR ? process.env.MASK_EVIDENCE_DIR + '/mask-error-' + width + '.png' : undefined }), contentType: 'image/png' });
  });
}

test('without an on-device model the masked export is prepared by code and approval follows', async ({ page }) => {
  await openCase(page, 'OK', 'unavailable');
  await page.getByRole('button', { name: 'Mask suggested areas' }).click();
  await page.getByRole('button', { name: 'Check masked export' }).click();
  await expect(page.getByText('Checked without on-device model', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue to approval' })).toHaveAttribute('href', '#/tech/approve');
  expect((await readExport(page)).masks.length).toBeGreaterThan(0);
});
