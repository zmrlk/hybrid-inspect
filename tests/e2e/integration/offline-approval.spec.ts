import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { CaseApproval } from '../../../src/data/repository';

let server: ViteDevServer;
test.beforeAll(async () => {
  server = await createServer({ cacheDir: '.vite/offline-approval', server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
});
test.afterAll(async () => { await server?.close(); });

async function recordApprovals(page: Page) {
  await page.evaluate(async path => {
    const { useApp } = await import(path);
    const repo = useApp().repo;
    const save = repo.approveCase.bind(repo);
    // An HTTP recording transport at the repository boundary retains the memory adapter's case semantics.
    repo.approveCase = async (approval: CaseApproval) => {
      const res = await fetch('/test-approved-export', { method: 'POST', body: JSON.stringify(approval,
        (_key, value) => value instanceof Uint8Array ? Array.from(value) : value) });
      if (!res.ok) throw new Error('Recording transport failed');
      return save(approval);
    };
  }, '/src/app/context.svelte.ts');
}

for (const width of [390, 1440]) {
  test('captures, checks and approves offline, then sends one approved export at ' + width, async ({ page, context }, info) => {
    test.setTimeout(90000);
    page.setDefaultTimeout(10000);
    const withNano = width === 1440;
    const symptom = withNano ? 'Debris on the outdoor heat exchanger' : 'Hissing, oil stain, E-LP';
    await page.addInitScript(({ withNano, symptom }) => {
      const model = {
        availability: async () => 'available',
        create: async () => ({
          destroy() {},
          async prompt(_: unknown, options: { responseConstraint: { properties: Record<string, unknown> } }) {
            const fields = options.responseConstraint.properties;
            if ('fieldActionId' in fields) return JSON.stringify({ kind: 'fix_on_site', fieldActionId: 'fa_aw9_clean_hx', summary: 'Inspect the coil.' });
            if ('nameplate' in fields) return JSON.stringify({ nameplate: 'READABLE', manufacturer: 'Tavmelby', model: 'AW-9',
              serialNumber: 'AW9-25-1182', errorCode: null, phoneInFrame: false });
            if ('personalData' in fields) return JSON.stringify({ personalData: 'NONE', items: [] });
            if ('equipment' in fields) return JSON.stringify({ equipment: 'EQUIPMENT_VISIBLE' });
            return JSON.stringify({ photoCheck: 'OK', privacy: 'CLEAN', findings: [],
              card: { equipment: 'AW-9', serialNumber: 'AW9-25-1182', symptom, workDone: null, nextStep: null, severity: 'LOW' } });
          },
        }),
      };
      Object.defineProperty(window, 'LanguageModel', { configurable: true, value: withNano ? model : undefined });
    }, { withNano, symptom });
    await page.setViewportSize({ width, height: 900 });
    const url = server.resolvedUrls!.local[0];
    const writes: string[] = [];
    const deliveries: CaseApproval[] = [];
    context.on('request', request => {
      if (request.method() !== 'GET') writes.push(request.url());
    });
    await context.route('**/test-approved-export', async route => {
      deliveries.push(route.request().postDataJSON());
      await route.fulfill({ status: 204 });
    });
    await page.goto(url + '?case=offline-check#/tech/capture');
    const peer = await context.newPage();
    await peer.goto(url + '#/tech/today');
    await Promise.all([recordApprovals(page), recordApprovals(peer)]);
    await context.setOffline(true);
    await expect(page.getByText('Add a voice note', { exact: true })).toBeVisible();
    await page.getByLabel('Choose device photo').setInputFiles('public/demo/heat-pump/images/hp-01.png');
    await expect(page.getByAltText('Captured device')).toBeVisible();
    await page.getByText('Add a voice note', { exact: true }).click();
    await page.getByLabel('Field note').fill('RAW LOCAL OBSERVATION');
    await page.getByRole('link', { name: withNano ? 'Check photo' : 'Fill card manually' }).click();
    if (!withNano) {
      await page.getByRole('button', { name: 'Fill card manually' }).click();
      await page.getByLabel('Model', { exact: true }).fill('AW-9');
      await page.getByLabel('Serial number', { exact: true }).fill('AW9-25-1182');
      await page.getByLabel('Symptom', { exact: true }).fill(symptom);
      await page.getByRole('button', { name: 'Save card on this device' }).click();
    }
    await page.getByRole('link', { name: 'Review what leaves →' }).click();
    const surface = page.getByRole('img', { name: 'Mask selection' });
    await surface.scrollIntoViewIfNeeded();
    const box = (await surface.boundingBox())!;
    for (const [i, [x1, y1, x2, y2]] of [[0.68, 0.03, 0.97, 0.32], [0.15, 0.35, 0.4, 0.55]].entries()) {
      await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 4 });
      await page.mouse.up();
      await expect(page.getByText((i + 1) + ' mask(s)', { exact: true })).toBeVisible();
    }
    await page.getByRole('button', { name: 'Check masked export' }).click();
    await page.getByRole('link', { name: 'Continue to approval' }).click();
    await page.getByRole('button', { name: /^wo_hp_0001 · / }).click();
    if (!withNano) await page.getByRole('checkbox', { name: /I checked the masked photo/ }).click();
    const button = page.getByRole('button', { name: /^(Re-)?approve export$/i });
    await expect(button).toBeEnabled();
    const version = await page.locator('article.approval').getAttribute('data-version');
    const digest = await page.getByRole('img', { name: 'Masked JPEG for the service network' }).evaluate(async (img: HTMLImageElement) => {
      const bytes = await (await fetch(img.src)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
    });
    const send = page.getByRole('button', { name: 'Send export' });
    await expect(send).toBeDisabled();
    await button.click();
    await expect(send).toBeEnabled();
    expect(writes).toEqual([]);
    await send.click();
    await expect(page.getByText('Offline decision', { exact: true })).toBeVisible();
    await expect(page.getByText(/Approved export waiting to send/)).toBeVisible();
    await page.screenshot({ path: info.outputPath('offline-' + width + '.png'), fullPage: true });
    expect(writes).toEqual([]);
    await expect(peer.getByText('Offline · 1 waiting', { exact: true })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText(/Approved export waiting to send/)).toHaveCount(0);
    await expect(page.getByText('Offline decision', { exact: true })).toBeVisible();
    await context.setOffline(true);
    await context.setOffline(false);
    await page.evaluate(async path => {
      const { flushExports } = await import(path);
      const contextPath = '/src/app/context.svelte.ts';
      const { useApp } = await import(contextPath);
      await flushExports(useApp());
    }, '/src/lib/drafts/approvedExports.ts');
    expect(writes).toEqual([url + 'test-approved-export']);
    expect(deliveries).toHaveLength(1);
    const [delivery] = deliveries;
    expect(delivery.sharedCase.payload).toMatchObject({ version, imageSha256: digest, site: null, card: { symptom } });
    expect(delivery.sharedCase.decision).toMatchObject(withNano
      ? { origin: 'on_device', offline: true, bytesSent: 0, fieldActionId: 'fa_aw9_clean_hx' }
      : { origin: 'manual', offline: true, bytesSent: 0, stopRuleIds: ['stop_aw9_refrigerant_leak'] });
    expect(delivery.audit.after).toBe(version);
    const bytes = Buffer.from(delivery.image!.jpeg);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(digest);
    expect(bytes).not.toEqual(readFileSync('public/demo/heat-pump/images/hp-01.png'));
    expect(JSON.stringify(delivery)).not.toContain('RAW LOCAL OBSERVATION');
  });
}
