import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import type { ActiveCaseDraft } from '../../../../../src/domain';

test.use({ serviceWorkers: 'block' });
let server: ViteDevServer;
let url: string;
test.beforeAll(async () => {
  server = await createServer({ envDir: false, cacheDir: '.vite/split-test', server: { host: '127.0.0.1', port: 0, hmr: false },
    define: { 'import.meta.env.VITE_FIREBASE_API_KEY': JSON.stringify('test-key'),
      'import.meta.env.VITE_FIREBASE_AUTH_DOMAIN': JSON.stringify('test.firebaseapp.com'),
      'import.meta.env.VITE_FIREBASE_PROJECT_ID': JSON.stringify('test-project'),
      'import.meta.env.VITE_FIREBASE_APP_ID': JSON.stringify('1:1:web:test') } });
  await server.listen();
  url = server.resolvedUrls!.local[0];
});
test.afterAll(async () => { await server?.close(); });

test('only the approved technical fields reach the cloud request after a manual split', async ({ page }) => {
  await page.addInitScript(() => delete (window as { LanguageModel?: unknown }).LanguageModel);
  const traffic: string[] = [];
  const decisions: string[] = [];
  await page.route(/^https?:/, async route => {
    const request = route.request();
    traffic.push(request.url(), request.postData() ?? '');
    if (request.url().includes(':generateContent')) decisions.push(request.postData() ?? '');
    if (new URL(request.url()).origin === new URL(url).origin) return route.continue();
    return route.abort();
  });
  await page.goto(url + '#/tech/today');
  await page.getByRole('button', { name: 'Load demo visit' }).click();
  const fields = { 'Visit address': '14 Sample Street', 'Contact phone': '+00 555 0199', 'Visit amount': '837 EUR',
    'Payment status': 'Unpaid', Equipment: 'Tavmelby AW-9', Symptom: 'Cold flow', 'Steps taken': 'Replaced inlet sensor' };
  const note = Object.values(fields).join('. ');
  await page.getByLabel('Note text').fill(note);
  await page.getByRole('button', { name: 'Split visit note' }).click();
  await expect(page.getByText(/Manual split ·/)).toBeVisible();
  for (const [label, value] of Object.entries(fields)) await page.getByLabel(label, { exact: true }).fill(value);
  // Attach an already inspected synthetic photo and a linked network visit as in the approval tests.
  await page.evaluate(async modules => {
    const { useApp } = await import(modules.context);
    const { loadDirectory } = await import(modules.directory);
    const { openCaptureDraft } = await import(modules.capture);
    const { maskForCloud } = await import(modules.mask);
    const app = useApp();
    const job = (await loadDirectory(app)).jobs.at(-1);
    const { draft }: {draft: ActiveCaseDraft} = await openCaptureDraft(job.caseId, app.drafts);
    const rawPhoto = await (await fetch('/demo/heat-pump/images/hp-01.png')).blob();
    const masks = [{ x: 774, y: 86, width: 114, height: 176 }, { x: 200, y: 288, width: 215, height: 123 }];
    await app.drafts.save({ ...draft, rawPhoto, masks, maskedExport: await maskForCloud(rawPhoto, masks),
      visitId: 'visit_hp_0001', workOrderId: 'wo_hp_0001', deviceId: 'dev_hp_0001',
      review: { photoCheck: 'OK', privacy: 'CLEAN', findings: [], card: draft.card, source: 'code_only' } });
  }, { context: '/src/app/context.svelte.ts', directory: '/src/screens/tech/customers/directory.ts',
    capture: '/src/screens/tech/capture/draft.ts', mask: '/src/lib/privacy/payload.ts' });
  await page.getByRole('button', { name: 'Confirm split and review case' }).click();
  await page.getByText(/I checked the masked photo/).click();
  const approve = page.getByRole('button', { name: /approve & get decision/i });
  await expect(approve).toBeEnabled();
  const local = await page.evaluate(async modules => {
    const { useApp } = await import(modules.context);
    const { loadDirectory } = await import(modules.directory);
    return (await loadDirectory(useApp())).jobs.at(-1).visitSplit.fields;
  }, { context: '/src/app/context.svelte.ts', directory: '/src/screens/tech/customers/directory.ts' });
  expect(local).toMatchObject({ address: fields['Visit address'], phone: fields['Contact phone'],
    amount: fields['Visit amount'], payment: fields['Payment status'] });
  expect(decisions).toHaveLength(0);
  await approve.click();
  await expect.poll(() => decisions.length).toBeGreaterThan(0);
  expect(decisions[0]).toContain('Replaced inlet sensor');
  for (const value of Object.values(fields).slice(0, 4)) expect(traffic.join('\n')).not.toContain(value);
});
