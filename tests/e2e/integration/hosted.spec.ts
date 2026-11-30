/**
 * Three demo cases pass between a technician device and a network device through the app's screens
 * and one Firestore sandbox. Two browser contexts are two devices with their own anonymous identity.
 *
 * Hosted: `REDACTBAY_URL=https://<site> npm run test:e2e -- integration/hosted.spec.ts` opens that
 * address directly, whatever the local baseURL is.
 * Emulators: `firebase emulators:exec --only auth,firestore --project carnet-c6be0 "npx playwright test integration/hosted.spec.ts"`
 * runs the local build against the Auth and Firestore emulators and refuses every other host.
 * Without either, the file is skipped.
 */
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { build } from 'vite';
import { EVIDENCE_KINDS } from '../../../src/domain/vocab';
import { headings } from '../../../src/screens/tech/decision/review';
import heatPump from '../../../contracts/examples/case-1-heat-pump-fix-on-site.json' with { type: 'json' };

const hostedUrl = process.env.REDACTBAY_URL;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const PREFIX = '/__hosted-probe/';
const LOOPBACK = new Set(['localhost', '127.0.0.1']);
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' };
const FA_104 = heatPump.FieldAction.find((a) => a.id === 'fa_aw9_clean_hx')!;

/** The service card the probe stores with the D1 draft; the on-device stand-in reads the same card back. */
const HEAT_PUMP_CARD = {
  equipment: 'Tavmelby AW-9 outdoor heat pump', serialNumber: 'AW9-25-1182', severity: 'LOW',
  symptom: 'E-HP stop after 20 min; outdoor fins blocked by leaves, delta T 11.2 K.', workDone: null, nextStep: null,
};
const STUB_DECISION = {
  kind: 'fix_on_site', fieldActionId: 'fa_aw9_clean_hx', summary: 'Clean the outdoor heat exchanger.', citations: [], missingEvidence: [],
  warranty: { status: 'NEEDS_REVIEW', reason: 'Seasonal cleaning is maintenance.', docId: null, pdfPage: null, quote: null },
};
const outDir = mkdtempSync(join(tmpdir(), 'hosted-probe-'));

test.skip(!hostedUrl && !(authHost && firestoreHost), 'Set REDACTBAY_URL, or run inside `firebase emulators:exec --only auth,firestore`.');

// The probe page is fulfilled by the test and has no address, so Chromium treats it as public and
// refuses its calls to the emulators on loopback.
test.use({ launchOptions: { args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] } });

test.beforeAll(async () => {
  // The probe calls the hosted project like the deployed app does, not with the end-to-end test provider.
  if (hostedUrl) delete process.env.VITE_APPCHECK_PROVIDER;
  await build({
    configFile: false, logLevel: 'warn', base: PREFIX, envDir: fileURLToPath(new URL('../../..', import.meta.url)),
    root: fileURLToPath(new URL('./hosted', import.meta.url)),
    build: { outDir, emptyOutDir: true, rollupOptions: { input: 'probe.html' } },
  });
});

/** One device: its own storage and anonymous identity, with the probe page served on the app's origin. */
async function device(browser: Browser, origin: string, width = 1440, nano = true): Promise<BrowserContext> {
  const context = await browser.newContext({ serviceWorkers: 'block', baseURL: origin, viewport: { width, height: width < 600 ? 844 : 900 } });
  if (!nano) {
    // A jury's ordinary Chrome: the Prompt API is absent, so the app takes its no-model path.
    await context.addInitScript(() => { Object.defineProperty(window, 'LanguageModel', { configurable: true, value: undefined }); });
  }
  // Playwright's Chromium has no Gemini Nano: the on-device re-check before export answers "clean" here.
  // The cloud decision is what this file checks; the on-device model has its own Chrome run.
  if (nano) await context.addInitScript((card) => {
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
  }, HEAT_PUMP_CARD);
  if (hostedUrl) {
    // An automated browser fails reCAPTCHA Enterprise attestation, so the hosted run proves the live model with a
    // debug token registered in the project's App Check settings. It comes from the environment, never from the repo,
    // and is set only in documents of the app's own origin, so third-party frames such as reCAPTCHA never receive it.
    const token = process.env.APPCHECK_DEBUG_TOKEN;
    if (token) await context.addInitScript(([origin, value]) => {
      if (location.origin === origin) Object.assign(globalThis, { FIREBASE_APPCHECK_DEBUG_TOKEN: value });
    }, [new URL(hostedUrl).origin, token]);
  } else {
    await context.addInitScript(([auth, firestore]) => {
      // Debug mode keeps App Check from loading reCAPTCHA; its token exchange is refused below and the emulators ignore App Check.
      Object.assign(globalThis, {
        __FIREBASE_DEFAULTS__: { emulatorHosts: { auth, firestore } }, FIREBASE_APPCHECK_DEBUG_TOKEN: 'emulator-only',
      });
    }, [authHost!, firestoreHost!].map((host) => host.replace('127.0.0.1', 'localhost')));
    // Nothing may reach the real project. Loopback is left unrouted: intercepting it breaks the emulators' CORS.
    await context.route((url) => !LOOPBACK.has(url.hostname), (route) => route.abort());
    // Without the real project the cloud model answers at the HTTP boundary, in the Gemini REST shape.
    await context.route(/firebasevertexai\.googleapis\.com\/.*:generateContent/, (route) => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(STUB_DECISION) }] }, finishReason: 'STOP' }] }),
    }));
  }
  await context.route(`**${PREFIX}**`, (route) => {
    const file = normalize(new URL(route.request().url()).pathname.slice(PREFIX.length));
    if (file.startsWith('..')) return route.fulfill({ status: 404 });
    try {
      return route.fulfill({ body: readFileSync(join(outDir, file)), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
    } catch {
      return route.fulfill({ status: 404 });
    }
  });
  return context;
}

async function probe<T>(page: Page, call: 'seed' | 'join' | 'draft', arg?: string): Promise<T> {
  await page.goto(`${PREFIX}probe.html`);
  await expect(page).toHaveTitle('ready');
  return page.evaluate(([name, value]) => (globalThis as any).probe[name](value), [call, arg] as const);
}

interface Demo { network: Page; tech: Page; demoId: string; open(page: Page, screen: string, code?: string): Promise<unknown> }

/** The owner device seeds a fresh sandbox (network admin and owner technician); a second device joins it with a code. */
async function demo(browser: Browser, baseURL: string | undefined, nano = true): Promise<Demo> {
  const origin = hostedUrl ? new URL(hostedUrl).origin : baseURL!;
  const network = await (await device(browser, origin)).newPage();
  const tech = await (await device(browser, origin, 390, nano)).newPage();
  const owner = await probe<{ uid: string; demoId: string; code: string }>(network, 'seed');
  const member = await probe<{ uid: string }>(tech, 'join', owner.code);
  expect(member.uid).not.toBe(owner.uid);
  const open = (page: Page, screen: string, code?: string) =>
    page.goto(`/?sandbox=${owner.demoId}${code ? '&case=' + code : ''}#/${screen}`);
  return { network, tech, demoId: owner.demoId, open };
}

async function evidence(page: Page, name: string) {
  const path = test.info().outputPath(name + '.png');
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await test.info().attach(name, { path, contentType: 'image/png' });
}

const queueRow = (page: Page, code: string) =>
  page.getByRole('table').getByRole('row').filter({ has: page.getByRole('cell', { name: new RegExp('^' + code) }) });

test('three cases pass between the technician and the network on one Firestore sandbox', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const { network, tech, open } = await demo(browser, baseURL);

  await test.step('both roles open their own screens on the shared sandbox', async () => {
    await open(network, 'network/queue');
    await expect(network.getByRole('heading', { name: 'Cases & claims', level: 1 })).toBeVisible();
    await expect(queueRow(network, 'C-2291')).toContainText('STOP');
    await open(tech, 'tech/today');
    await expect(tech.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
    await expect(tech.getByText('4 visits', { exact: false })).toBeVisible();
  });

  await test.step('D2 espresso C-2288: no partner authorization, so the technician asks the network', async () => {
    await open(tech, 'tech/decision', 'C-2288');
    await expect(tech.getByText('No Brevaro authorization for espresso machine.')).toBeVisible();
    await tech.getByRole('button', { name: 'Ask network' }).click();
    await expect(tech.getByRole('status').filter({ hasText: 'Review requested' })).toBeVisible();
    // The request is stored in Firestore and shows up in the case's conversation after a fresh load.
    await open(tech, 'tech/messages', 'C-2288');
    await expect(tech.getByRole('list', { name: 'Conversation' }))
      .toContainText('Please review the service decision and confirm the next step for this case.');

    // The network answers in the case and the reply returns to the technician's conversation.
    const reply = 'Gasket BRV-GSK-58 is approved for this machine; replace it on site.';
    await open(network, 'network/case', 'C-2288');
    const field = network.getByLabel(/^Reply to .* \(C-2288\)$/);
    await field.pressSequentially(reply);
    await expect(field).toHaveValue(reply);
    await network.getByRole('button', { name: 'Send reply →' }).click();
    await expect(network.getByRole('list', { name: 'Conversation' })).toContainText(reply);
    await expect(tech.getByRole('list', { name: 'Conversation' })).toContainText(reply);
    await evidence(tech, 'd2-tech-messages-reply-390');

  });

  await test.step('D3 Halvorn C-2291: STOP, claim sent, and the network queue shows it submitted', async () => {
    await open(network, 'network/queue');
    await expect(queueRow(network, 'C-2291')).toContainText('STOP');
    await open(tech, 'tech/decision', 'C-2291');
    await expect(tech.getByText('STOP · Rule SR-04', { exact: false })).toBeVisible();
    await expect(tech.getByText('Keep the pump isolated and locked out')).toBeVisible();
    await tech.getByRole('button', { name: 'Send STOP claim' }).click();
    await expect(tech.getByRole('status').filter({ hasText: 'Review requested' })).toBeVisible();

    await open(tech, 'tech/close', 'C-2291');
    await tech.getByRole('checkbox', { name: 'Parts needed · Second visit' }).check();
    await tech.getByRole('button', { name: 'Close visit' }).click();
    await expect(tech.getByRole('heading', { name: 'Visit closed', level: 1 })).toBeVisible();
    await tech.getByRole('button', { name: 'Send warranty claim' }).click();
    await expect(tech.getByLabel('Warranty claim')).toContainText('submitted');

    // The network device was not reloaded: the status arrives through its Firestore listener.
    await expect(queueRow(network, 'C-2291')).toContainText('Submitted');
    await expect(network.getByRole('link', { name: 'Adjudicate C-2291 →' })).toBeVisible();
    await evidence(tech, 'd3-tech-claim-submitted-390');
    await evidence(network, 'd3-network-queue-submitted-1440');

    // A person at the warranty desk decides; the status returns to the technician's open close screen.
    await network.getByRole('link', { name: 'Adjudicate C-2291 →' }).click();
    await expect(network.getByRole('heading', { name: 'Claim · C-2291', level: 1 })).toBeVisible();
    await network.getByRole('button', { name: 'Reject & send quote' }).click();
    await expect(network.getByRole('region', { name: 'Warranty claim' })).toContainText('Unjustified');
    // The technician's close screen was not reloaded: the desk's decision arrives through its claim listener.
    await expect(tech.getByLabel('Warranty claim')).toContainText('unjustified');
    await evidence(network, 'd3-network-claim-decided-1440');
    await evidence(tech, 'd3-tech-claim-decided-390');
  });

  await test.step('missing evidence C-2290: the technician sees what to collect, the network sees the case returned', async () => {
    await open(tech, 'tech/decision', 'C-2290');
    await expect(tech.getByText('Collect missing evidence')).toBeVisible();
    await expect(tech.getByText('nameplate photo')).toBeVisible();
    await expect(tech.getByText('commissioning record')).toBeVisible();
    await open(network, 'network/queue');
    await expect(queueRow(network, 'C-2290')).toContainText('Missing photo');
  });
});

test('D1 heat pump: a new masked photo is approved, decided in the cloud and repaired on site', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const { tech, open } = await demo(browser, baseURL);
  const caseId = 'case_d1_' + Date.now().toString(36);
  await probe(tech, 'draft', caseId);
  await open(tech, 'tech/approve', caseId);
  await tech.getByRole('button', { name: /^(Re-)?approve export$/i }).click();
  await tech.getByRole('button', { name: 'Send export' }).click();
  await expect(tech).toHaveURL(/#\/tech\/decision$/, { timeout: 60_000 });
  // The badge names the model that answered, with its time and the bytes sent; a demo fixture would say so.
  // The badge sits next to other text, so the pattern is not anchored.
  const source = tech.locator('main').getByText(/(In the cloud|On device)\s*· (<0\.1|\d+\.\d) s · \d+ KB/).first();
  await expect(source).toBeVisible({ timeout: 60_000 });
  await test.info().attach('d1-decision-source', { body: (await source.textContent())! + (hostedUrl ? ' (live model)' : ' (emulators, model answered at the HTTP boundary)'), contentType: 'text/plain' });
  await expect(tech.getByText('FA-104')).toBeVisible();

  // Safety checks and steps come from the approved catalogue action, as the screen shows them.
  for (const item of FA_104.safety) await tech.getByRole('checkbox', { name: item }).check();
  for (const step of FA_104.steps) await tech.getByRole('checkbox', { name: step }).check();
  await tech.getByRole('button', { name: 'Save: Fixed on first visit' }).click();
  await expect(tech.getByRole('heading', { name: 'Close visit', level: 1 })).toBeVisible();
  await tech.getByRole('button', { name: 'Close visit' }).click();
  await expect(tech.getByRole('heading', { name: 'Visit closed', level: 1 })).toBeVisible();
  // A reload reads the closed visit back from Firestore, not from the screen's memory.
  await tech.reload();
  await expect(tech.getByRole('heading', { name: 'Visit closed', level: 1 })).toBeVisible();
  await expect(tech.getByText('Fixed on first visit')).toBeVisible();
  await evidence(tech, 'd1-tech-visit-closed-390');
});

// Criterion 3: a boundary case on the live model, on a new visit photo (case-05) rather than a seeded case.
// Only the hosted run calls the model; the emulator stub always repairs.
test('live model: collect evidence on a new visit photo (case-05) with an unreadable nameplate', async ({ browser, baseURL }) => {
  test.skip(!hostedUrl, 'Needs the live model on the hosted project.');
  test.setTimeout(180_000);
  const { tech, open } = await demo(browser, baseURL);
  const caseId = 'case_case05_' + Date.now().toString(36);
  await probe(tech, 'draft', caseId + '|unreadable_nameplate');
  await open(tech, 'tech/approve', caseId);
  await tech.getByRole('button', { name: /^(Re-)?approve export$/i }).click();
  await tech.getByRole('button', { name: 'Send export' }).click();
  await expect(tech).toHaveURL(/#\/tech\/decision$/, { timeout: 90_000 });
  const main = tech.locator('main');
  await expect(main.getByText(/In the cloud\s*· (<0\.1|\d+\.\d) s · \d+ KB/).first()).toBeVisible({ timeout: 90_000 });
  await expect(main.getByText(/On device\s*·/)).toHaveCount(0);
  await expect(main.getByText(headings.collect_evidence, { exact: true })).toBeVisible();
  const shown = await main.innerText();
  await test.info().attach('case05-live-decision', { body: shown, contentType: 'text/plain' });
  await evidence(tech, 'case05-live-decision-390');
  // No serial and no commissioning record: the gateway must not hand out repair steps.
  await expect(tech.getByRole('checkbox', { name: 'Remove the side panel' })).toHaveCount(0);
  const missing = EVIDENCE_KINDS.map(kind => kind.replaceAll('_', ' '));
  const listed = await main.locator('p').allInnerTexts();
  expect(listed.map(t => t.trim()).filter(t => missing.includes(t)).length).toBeGreaterThan(0);
  // A warranty position is quoted with its page; without a confirmed clause the decision files no claim and
  // its summary, written by code, never calls the repair covered.
  const terms = main.getByText('Warranty terms', { exact: true });
  if (await terms.count()) {
    await expect(terms.first().locator('xpath=..')).toContainText(/p\. \d+/);
  } else {
    await expect(main.getByText(headings.file_warranty_claim, { exact: true })).toHaveCount(0);
    await expect(main.locator('section b.title').first()).not.toHaveText(/covered|file a claim/i);
  }
});

test('a device outside the sandbox and a technician on network screens are refused', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { tech, demoId, open } = await demo(browser, baseURL);
  const stranger = await (await device(browser, hostedUrl ? new URL(hostedUrl).origin : baseURL!)).newPage();
  await stranger.goto(`/?sandbox=${demoId}#/tech/today`);
  await expect(stranger.getByText('Could not open the service workspace.', { exact: false })).toBeVisible();
  await expect(stranger.getByText('C-2284')).toHaveCount(0);

  await open(tech, 'network/queue');
  await expect(tech.getByText('cannot open this screen', { exact: false })).toBeVisible();
  await expect(tech.getByText('C-2291')).toHaveCount(0);
});

test('without signal the technician keeps the decision but cannot ask the network', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { tech, open } = await demo(browser, baseURL);
  await open(tech, 'tech/decision', 'C-2288');
  await expect(tech.getByText('No Brevaro authorization for espresso machine.')).toBeVisible();
  await tech.context().setOffline(true);
  await expect(tech.getByRole('button', { name: 'Ask network' })).toBeDisabled();
  await expect(tech.getByText('No Brevaro authorization for espresso machine.')).toBeVisible();
  await tech.context().setOffline(false);
  await expect(tech.getByRole('button', { name: 'Ask network' })).toBeEnabled();
});

test('D2 espresso C-2288: the technician arrives, repairs, and books the gasket from the van', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { tech, open } = await demo(browser, baseURL);
  await open(tech, 'tech/case', 'C-2288');
  for (const item of ['Match the serial number on the device.', 'Confirm the reported symptom with the site contact.']) {
    await tech.getByRole('checkbox', { name: item }).check();
  }
  await tech.getByRole('button', { name: 'Confirm arrival' }).click();
  await open(tech, 'tech/close', 'C-2288');
  await tech.getByRole('checkbox', { name: 'Fixed on first visit' }).check();
  // "Fixed" pre-selects one of each van part the decision called for; tapping the row would untap it.
  await expect(tech.getByRole('button', { name: /\(BRV-GSK-58\) 1 from van · Restock/ })).toBeVisible();
  await tech.getByRole('button', { name: 'Close visit' }).click();
  await expect(tech.getByRole('heading', { name: 'Visit closed', level: 1 })).toBeVisible();
  await tech.reload();
  await expect(tech.getByText('BRV-GSK-58')).toBeVisible();
  await evidence(tech, 'd2-tech-visit-closed-390');
});

test('without Gemini Nano a manual card, masks and the technician confirmation reach a cloud decision', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const { tech, open } = await demo(browser, baseURL, false);
  const aiBodies: string[] = [];
  tech.on('request', (r) => { if (r.url().includes(':generateContent')) aiBodies.push(r.postData() ?? ''); });
  const caseId = 'case_nonano_' + Date.now().toString(36);

  await open(tech, 'tech/capture', caseId);
  await tech.getByLabel('Choose device photo').setInputFiles('public/demo/heat-pump/images/hp-01.png');
  await tech.getByRole('link', { name: 'Fill card manually' }).click();
  await expect(tech.getByText('Manual mode · No local model')).toBeVisible();
  await tech.getByRole('button', { name: 'Fill card manually' }).click();
  await tech.getByLabel('Model', { exact: true }).fill(HEAT_PUMP_CARD.equipment);
  await tech.getByLabel('Serial number', { exact: true }).fill(HEAT_PUMP_CARD.serialNumber);
  await tech.getByLabel('Symptom', { exact: true }).fill(HEAT_PUMP_CARD.symptom);
  await tech.getByRole('button', { name: 'Save card on this device' }).click();
  // Nothing claims the photo is clean: only the pixel check has looked at it.
  await expect(tech.getByText('Checked without on-device model · Mask any personal data')).toBeVisible();

  await tech.getByRole('link', { name: 'Review what leaves →' }).click();
  // Without a model nothing suggests areas: the technician masks the window (a face) and the note with a phone number.
  const surface = (await tech.getByRole('img', { name: 'Mask selection' }).boundingBox())!;
  for (const [i, [x1, y1, x2, y2]] of [[0.68, 0.03, 0.97, 0.32], [0.15, 0.35, 0.4, 0.55]].entries()) {
    await tech.mouse.move(surface.x + surface.width * x1, surface.y + surface.height * y1);
    await tech.mouse.down();
    await tech.mouse.move(surface.x + surface.width * x2, surface.y + surface.height * y2, { steps: 4 });
    await tech.mouse.up();
    // Each mask is saved before the editor takes the next one.
    await expect(tech.getByText(`${i + 1} mask(s)`, { exact: true })).toBeVisible();
  }
  await tech.getByRole('button', { name: 'Check masked export' }).click();
  await expect(tech.getByText('Checked without on-device model', { exact: true })).toBeVisible();
  await tech.getByRole('link', { name: 'Continue to approval' }).click();

  await tech.getByRole('button', { name: /^wo_hp_0001 · / }).click();
  // No preview and no approval until the technician confirms the masks.
  await expect(tech.getByRole('button', { name: /approve export/i })).toHaveCount(0);
  const confirm = tech.getByRole('checkbox', { name: 'I checked the masked photo: the masks cover all personal data' });
  await expect(confirm).toBeVisible();
  await evidence(tech, 'nonano-tech-confirm-390');
  // Confirming builds the preview at once and replaces the confirmation card, so this is a click, not check().
  await confirm.click();
  await expect(tech.getByText('Checked without on-device model · confirmed by you')).toBeVisible();
  await evidence(tech, 'nonano-tech-what-leaves-390');
  await tech.getByRole('button', { name: /^(Re-)?approve export$/i }).click();
  await tech.getByRole('button', { name: 'Send export' }).click();
  await expect(tech).toHaveURL(/#\/tech\/decision$/, { timeout: 60_000 });
  await expect(tech.getByText('FA-104')).toBeVisible({ timeout: 60_000 });
  await evidence(tech, 'nonano-tech-decision-390');

  // Only the approved export left: the raw photo is not in the model request.
  expect(aiBodies.length).toBeGreaterThan(0);
  const raw = readFileSync('public/demo/heat-pump/images/hp-01.png').toString('base64').slice(0, 4096);
  for (const body of aiBodies) {
    expect(body).not.toContain(raw);
  }
});
