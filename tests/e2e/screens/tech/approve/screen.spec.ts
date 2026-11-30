import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createServer, type ViteDevServer } from 'vite';
import type { CustomerDirectory } from '../../../../../src/screens/tech/customers/directory';
import type { ActiveCaseDraft, CaseImage, SharedCase } from '../../../../../src/domain';

let server: ViteDevServer;
let url: string;
const contextModule = '/src/app/context.svelte.ts';
const maskModule = '/src/lib/privacy/payload.ts';

test.beforeAll(async () => {
  // The dev server lets the browser seed drafts and read back the app's real repository through their public APIs.
  server = await createServer({ cacheDir: '.vite/approval-tests', server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  url = server.resolvedUrls!.local[0];
});
test.afterAll(async () => { await server?.close(); });

const caseId = 'case_approval_test';
const equipment = 'Tavmelby AW-9 outdoor heat pump · hydraulic distribution assembly for the north workshop';
const symptom = 'During the morning inspection the pressure reading dropped after the circulation cycle.';
const approve = (page: Page) => page.getByRole('button', { name: /^(Re-)?approve export$/i });
const version = (page: Page) => page.locator('article.approval').getAttribute('data-version');
const shareSite = (page: Page) => page.getByText('Share site address', { exact: true }).click();

async function seed(page: Page, options: { note?: string; id?: string; detached?: boolean; workDone?: string; serial?: string; symptom?: string; manual?: boolean } = {}) {
  const { note = 'Synthetic local-only service observation', id = caseId, detached = false, workDone = 'Visual inspection', serial = 'AW9-25-1182' } = options;
  const manual = options.manual ?? false;
  const address = url + (manual ? '?case=' : '?demo=fixture&case=') + id;
  if (page.url().split('#')[0] !== address) await page.goto(address);
  await page.evaluate(async ({ id, equipment, symptom, note, detached, workDone, serial, manual, contextModule, maskModule }) => {
    const { useApp } = await import(contextModule);
    const { maskForCloud } = await import(maskModule);
    const rawPhoto = await (await fetch('/demo/heat-pump/images/hp-01.png')).blob();
    // The synthetic hp-01 scene contains a face in the window and a phone number on a tilted note.
    const masks = [{ x: 774, y: 86, width: 114, height: 176 }, { x: 200, y: 288, width: 215, height: 123 }];
    const maskedExport = await maskForCloud(rawPhoto, masks);
    const card = { equipment, symptom, serialNumber: serial, workDone, nextStep: null, severity: 'LOW' as const };
    const now = new Date().toISOString();
    const draft: ActiveCaseDraft = {
      id, visitId: detached ? null : 'visit_hp_0001', workOrderId: detached ? null : 'wo_hp_0001',
      deviceId: detached ? null : 'dev_hp_0001',
      rawPhoto, maskedExport, masks, note, card, review: { source: manual ? 'code_only' : 'on_device', photoCheck: 'OK', privacy: 'PERSONAL_DATA', card, findings: [
        { kind: 'face', cell: 'top-right', description: 'Face in the window' },
        { kind: 'phone_number', cell: 'left', description: 'Phone on a note' },
      ] },
      site: { addressLine: '12 Synthetic Lane', postalCode: '00000', city: 'Demo City', contactName: 'Service desk', contactPhone: null, accessNotes: null },
      startedAt: now, updatedAt: now,
    };
    await useApp().drafts.save(draft);
    location.hash = '#/tech/approve';
  }, { id, equipment, symptom: options.symptom ?? symptom, note, detached, workDone, serial, manual, contextModule, maskModule });
}

const record = (page: Page, id = caseId): Promise<SharedCase | null> => page.evaluate(async ({ contextModule, caseId }) => {
  const { useApp } = await import(contextModule);
  return useApp().repo.get('cases', caseId);
}, { contextModule, caseId: id });

async function changeDraft(page: Page, change: 'card' | 'mask' | 'bytes' | 'site') {
  const editor = await page.context().newPage();
  try {
    await editor.goto(url + '?demo=fixture&case=' + caseId);
    await editor.evaluate(async ({ caseId, change, contextModule }) => {
      const { useApp } = await import(contextModule);
      const store = useApp().drafts;
      const draft: ActiveCaseDraft = await store.load(caseId);
      if (change === 'mask') draft.masks[0].x += 25;
      if (change === 'card') draft.card.workDone = 'Changed after inspection';
      if (change === 'site') draft.site!.city = 'Second Demo City';
      if (change === 'bytes') draft.maskedExport = new Blob(['changed'], { type: 'image/jpeg' });
      await store.save(draft);
    }, { caseId, change, contextModule });
  } finally { await editor.close(); }
}

async function screenshot(page: Page, info: TestInfo, name: string, fullPage = true, bottom = false) {
  const dir = process.env.APPROVAL_EVIDENCE_DIR ?? info.outputDir;
  await mkdir(dir, { recursive: true });
  const path = join(dir, name + '.png');
  await page.evaluate(end => window.scrollTo(0, end ? document.documentElement.scrollHeight : 0), bottom);
  await page.screenshot({ path, fullPage });
  await info.attach(name, { path, contentType: 'image/png' });
}

test('sends exactly the previewed card, separately selected site, version and JPEG digest', async ({ page }) => {
  const outgoing: string[] = [];
  await page.route(/^https?:/, async route => {
    const request = route.request();
    if (request.method() !== 'GET' || new URL(request.url()).origin !== new URL(url).origin) {
      outgoing.push(request.method() + ' ' + new URL(request.url()).pathname);
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await seed(page);
  await expect(approve(page)).toBeEnabled();
  const firstVersion = await version(page);
  expect(firstVersion).toMatch(/^[0-9a-f]{32}$/);
  const send = page.getByRole('button', { name: 'Send export' });
  await approve(page).click();
  await expect(send).toBeEnabled();
  await shareSite(page);
  await expect(send).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Share site address' })).toBeChecked();
  await expect.poll(() => version(page)).toMatch(/^[0-9a-f]{32}$/);
  expect(await version(page)).not.toBe(firstVersion);
  const siteVersion = await version(page);
  await approve(page).click();
  await expect(send).toBeEnabled();
  await page.getByLabel('Contact phone').fill('555-010-0200');
  await expect(send).toBeDisabled();
  await expect.poll(() => version(page)).not.toBe(siteVersion);
  await expect.poll(() => version(page)).toMatch(/^[0-9a-f]{32}$/);
  const expectedVersion = await version(page);
  const hash = await page.getByRole('img', { name: 'Masked JPEG for the service network' }).evaluate(async (img: HTMLImageElement) => {
    const bytes = await (await fetch(img.src)).arrayBuffer();
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
  });
  await expect(page.getByRole('link', { name: 'Edit masks' }).getByTitle(hash, { exact: true })).toHaveAttribute('title', hash);
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  await expect(page).toHaveURL(/#\/tech\/decision$/);
  const saved = await record(page);
  expect(saved?.payload).toMatchObject({
    version: expectedVersion, imageSha256: hash, imageStored: true, maskCount: 2, privacyCheck: 'model_clean',
    card: { equipment, symptom, serialNumber: 'AW9-25-1182', workDone: 'Visual inspection', nextStep: null, severity: 'LOW' },
    device: { model: 'AW-9', serialNumber: 'AW9-25-1182' },
    site: { addressLine: '12 Synthetic Lane', postalCode: '00000', city: 'Demo City', contactName: 'Service desk', contactPhone: '555-010-0200', accessNotes: null },
  });
  expect(JSON.stringify(saved)).not.toContain('Synthetic local-only');
  const peer = await page.context().newPage();
  await peer.goto(url + '?demo=fixture&case=' + caseId);
  await expect.poll(() => record(peer)).toMatchObject({ id: caseId });
  const storedDigest = await peer.evaluate(async ({ contextModule, caseId }) => {
    const { useApp } = await import(contextModule);
    const image: CaseImage = await useApp().repo.getCaseImage(caseId);
    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(image.jpeg));
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  }, { contextModule, caseId });
  await peer.close();
  expect(storedDigest).toBe(hash);
  expect(outgoing).toEqual([]);
  const audit = await page.evaluate(async ({ contextModule, caseId }) => {
    const { useApp } = await import(contextModule);
    return useApp().repo.get('auditEvents', caseId + '__approved');
  }, { contextModule, caseId });
  expect(audit).toMatchObject({ action: 'payload.approved', after: expectedVersion, at: saved!.payload.approvedAt });
});

test('attaches a standalone capture to an assigned visit before sharing', async ({ page }) => {
  await seed(page, { note: 'Annual synthetic inspection', detached: true });
  await expect(approve(page)).toHaveCount(0);
  await page.getByRole('button', { name: /wo_0010/ }).click();
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  // The card names an AW-9 while this visit's device is an HX-1200 Mk II, so repair waits for the network.
  await expect(page.getByRole('region', { name: 'Escalate to the service network' })).toBeVisible();
  expect(await record(page)).toMatchObject({ deviceId: 'dev_0010', visitId: 'visit_0010', workOrderId: 'wo_0010',
    decision: { kind: 'escalate', fieldActionId: null, steps: [] } });
});

for (const change of ['card', 'mask', 'bytes', 'site'] as const) {
  test('rejects old approval after changing ' + change, async ({ page }) => {
    await seed(page);
    await expect(approve(page)).toBeEnabled();
    await approve(page).click();
    await expect(page.getByRole('button', { name: 'Send export' })).toBeEnabled();
    await changeDraft(page, change);
    await expect(page.getByText('The draft changed.', { exact: false })).toBeVisible();
    expect(await record(page)).toBeNull();
    if (change === 'card' || change === 'site') {
      await expect(page.getByRole('button', { name: 'Re-approve export' })).toBeEnabled();
      await expect(page.getByText('Approval reset', { exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole('alert')).toContainText('Check the masked photo again');
    }
  });
}

for (const screen of ['capture', 'photo', 'check', 'job'] as const) {
  test('withdraws the open export when the technician edits in ' + screen, async ({ page }) => {
    await seed(page);
    await approve(page).click();
    const send = page.getByRole('button', { name: 'Send export' });
    await expect(send).toBeEnabled();
    const editor = await page.context().newPage();
    await editor.goto(url + '?demo=fixture&case=' + caseId);
    if (screen === 'job') {
      await editor.evaluate(async ({ contextModule, caseId }) => {
        const directoryModule = '/src/screens/tech/customers/directory.ts';
        const jobsModule = '/src/screens/tech/job/jobs.ts';
        const { updateDirectory } = await import(directoryModule);
        const { createJob } = await import(jobsModule);
        const { useApp } = await import(contextModule);
        await updateDirectory(useApp(), (d: CustomerDirectory) => createJob(d, {
          customerId: d.customers[0].id, kind: 'work_order', device: 'Synthetic pump', fault: '', scheduledAt: '',
        }, { job: 'job_578', case: caseId }, new Date()));
      }, { contextModule, caseId });
    }
    await editor.evaluate(screen => { location.hash = '#/tech/' + screen; }, screen === 'photo' ? 'capture' : screen);
    if (screen === 'capture') {
      await editor.getByText(/Synthetic local-only service observation/).click();
      await editor.getByLabel('Field note').fill('Changed local observation');
      await expect(editor.getByText('Photo or note changed. Approve the export again.')).toBeVisible();
    } else if (screen === 'photo') {
      const photo = editor.getByLabel('Choose device photo');
      await expect(photo).toBeEnabled();
      await photo.setInputFiles('public/demo/images/case-01.png');
      await expect(editor.getByText('Photo or note changed. Approve the export again.')).toBeVisible();
    } else if (screen === 'check') {
      await editor.getByRole('region', { name: 'Check results' }).getByRole('button').click();
      await editor.getByLabel('Serial number', { exact: true }).fill('AW9-25-1199');
      await editor.getByRole('button', { name: 'Save card on this device' }).click();
      await expect(editor.getByText(/Previous approval withdrawn/)).toBeVisible();
    } else {
      await expect(editor.getByText('Export approved')).toBeVisible();
      await editor.getByLabel('Note text').fill('Local job note');
      await expect(editor.getByText('Export needs approval')).toBeVisible();
    }
    await expect(page.getByText('Approval reset', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send export', disabled: false })).toHaveCount(0);
    expect(await record(page)).toBeNull();
  });
}

test('a retry preserves the first approval and a later export cannot overwrite it', async ({ page }) => {
  await seed(page);
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  await expect(page).toHaveURL(/#\/tech\/decision$/);
  const first = await record(page);
  const draftAfterSending = await page.evaluate(async ({ contextModule, caseId }) => {
    const { useApp } = await import(contextModule);
    return useApp().drafts.load(caseId);
  }, { contextModule, caseId });
  expect(draftAfterSending).toBeNull();
  const reopen = async (workDone?: string) => {
    await page.evaluate(() => { location.hash = '#/tech/mask'; });
    await expect(page.getByRole('heading', { name: 'What leaves', exact: true })).toHaveCount(0);
    await seed(page, { workDone });
  };
  await reopen();
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  await expect(page).toHaveURL(/#\/tech\/decision$/);
  expect(await record(page)).toEqual(first);

  await reopen('A later, different repair');
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  await expect(page.getByRole('alert')).toContainText('A different version');
  expect(await record(page)).toEqual(first);
});

test('a serial that differs from the device record can be replaced before approval', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  await seed(page, { serial: 'HX850-26-0168' });
  const device = await page.evaluate(async ({ contextModule }) => {
    const { useApp } = await import(contextModule);
    return useApp().repo.get('devices', 'dev_hp_0001');
  }, { contextModule });
  await expect(page.getByText('Mismatch (' + device.serialNumber + ')', { exact: false })).toBeVisible();
  await expect(approve(page)).toBeEnabled();
  await screenshot(page, info, 'approve-mismatch-390', false);
  await screenshot(page, info, 'approve-mismatch-390-bottom', false, true);
  const lastField = await page.getByLabel('Work done').boundingBox();
  const action = await approve(page).boundingBox();
  expect(lastField!.y + lastField!.height).toBeLessThanOrEqual(action!.y);
  await page.getByRole('button', { name: 'Use ' + device.serialNumber }).click();
  await expect(page.getByRole('button', { name: 'Re-approve export' })).toBeVisible();
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  await expect(page).toHaveURL(/#\/tech\/decision$/);
  expect((await record(page))?.payload.card.serialNumber).toBe(device.serialNumber);
});

test('manual mask confirmation cannot share a customer name copied into the symptom', async ({ page }) => {
  const fixture = JSON.parse(readFileSync('public/demo/espresso/cases.json', 'utf8'))
    .find((item: { id: string }) => item.id === 'espresso-05');
  await page.addInitScript(() => Object.defineProperty(window, 'LanguageModel', { configurable: true, value: undefined }));
  const sent: string[] = [];
  page.on('request', request => {
    if (request.postData()?.includes(fixture.expected.noteFindings[0].text)) sent.push(request.url());
  });
  await seed(page, { manual: true, symptom: fixture.note, note: fixture.note });
  await page.getByRole('checkbox', { name: 'I checked the masked photo: the masks cover all personal data' }).click();
  await expect(page.getByRole('alert')).toContainText('Remove customer names and contact details from the service card');
  await expect(approve(page)).toHaveCount(0);
  expect(await record(page)).toBeNull();
  await expect(page.getByRole('link', { name: 'Edit service card' })).toHaveAttribute('href', '#/tech/check');
  await seed(page, { manual: true, id: caseId + '_clean', symptom: fixture.expected.card.symptom, note: fixture.note });
  await page.getByRole('checkbox', { name: 'I checked the masked photo: the masks cover all personal data' }).check();
  await expect(approve(page)).toBeEnabled();
  await page.route(/googleapis\.com/, route => route.abort());
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  await expect.poll(() => record(page, caseId + '_clean')).toMatchObject({
    payload: { privacyCheck: 'technician_confirmed', card: { symptom: fixture.expected.card.symptom } },
  });
  expect(JSON.stringify(await record(page, caseId + '_clean'))).not.toContain(fixture.expected.noteFindings[0].text);
  expect(sent).toEqual([]);
});

test('checks a newly saved directory name again before storing the approved preview', async ({ page }) => {
  const customer = 'Łucja Zorza';
  await seed(page, { workDone: 'Checked pump for ' + customer });
  await expect(approve(page)).toBeEnabled();
  const directoryModule = '/src/screens/tech/customers/directory.ts';
  await page.evaluate(async ({ contextModule, directoryModule, customer }) => {
    const { useApp } = await import(contextModule);
    const { updateDirectory } = await import(directoryModule);
    await updateDirectory(useApp(), (directory: CustomerDirectory) =>
      ({ ...directory, customers: [...directory.customers, { ...directory.customers[0], id: 'new_customer', name: customer }] }));
  }, { contextModule, directoryModule, customer });
  await approve(page).click();
  await page.getByRole('button', { name: 'Send export' }).click();
  await expect(page.getByRole('alert')).toContainText('Remove customer names');
  await expect(page.getByRole('button', { name: 'Send export' })).toHaveCount(0);
  expect(await record(page)).toBeNull();
});

for (const width of [1440, 390]) {
  test('reviews long data and a private-note error at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await seed(page);
    await expect(approve(page)).toBeEnabled();
    await approve(page).scrollIntoViewIfNeeded();
    await expect(approve(page)).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await approve(page).click();
    await page.getByText('Approved case data', { exact: true }).click();
    const approvedRecord = JSON.parse(await page.locator('.approval details pre').innerText());
    expect(approvedRecord.payload.site).toBeNull();
    expect(approvedRecord.payload.card.workDone).toBe('Visual inspection');
    await expect(page.getByRole('button', { name: 'Send export' })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await screenshot(page, info, 'approve-' + width);
    await page.getByRole('button', { name: 'Send export' }).click();
    await expect(page).toHaveURL(/#\/tech\/decision$/);
    expect((await record(page))?.payload.site).toBeNull();

    const privateNoteCase = caseId + '_private_note';
    await seed(page, { note: 'Contact dispatch@example.invalid about the pressure reading.', id: privateNoteCase });
    await expect(page.getByRole('alert')).toContainText('Remove contact details');
    await expect(page.getByRole('link', { name: 'Edit capture' })).toBeVisible();
    await expect(approve(page)).toHaveCount(0);
    expect(await record(page, privateNoteCase)).toBeNull();
    await screenshot(page, info, 'approve-error-' + width);
  });
}

for (const width of [390, 1440]) {
  test('shows the C-2284 demo visit like the prototype at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 1000 : 900 });
    await page.goto(url + '?demo=fixture&case=C-2284');
    await page.evaluate(async ({ contextModule, maskModule }) => {
      const { useApp } = await import(contextModule);
      const { maskForCloud } = await import(maskModule);
      const app = useApp();
      const order = await app.repo.get('workOrders', 'wo_hp_0001');
      const device = await app.repo.get('devices', order.deviceId);
      const rawPhoto = await (await fetch('/demo/heat-pump/images/hp-01.png')).blob();
      const masks = [{ x: 774, y: 86, width: 114, height: 176 }, { x: 200, y: 288, width: 215, height: 123 }];
      const card = { equipment: 'Tavmelby AW-9', serialNumber: device.serialNumber, symptom: 'E-HP stop after 20 min; fins blocked', workDone: null, nextStep: null, severity: null };
      const now = new Date().toISOString();
      await app.drafts.save({
        id: 'C-2284', visitId: 'visit_hp_0001', workOrderId: order.id, deviceId: device.id,
        rawPhoto, maskedExport: await maskForCloud(rawPhoto, masks), masks, note: 'Fins blocked by leaves', card,
        review: { photoCheck: 'OK', privacy: 'PERSONAL_DATA', card, findings: [
          { kind: 'face', cell: 'top-right', description: 'Face in the window' },
          { kind: 'phone_number', cell: 'left', description: 'Phone on a note' },
        ] },
        site: order.site, startedAt: now, updatedAt: now,
      });
      location.hash = '#/tech/approve';
    }, { contextModule, maskModule });
    await expect(approve(page)).toBeEnabled();
    await expect(page.getByText('Match', { exact: true })).toBeVisible();
    await screenshot(page, info, 'demo-C-2284-' + width, false);
  });
}

