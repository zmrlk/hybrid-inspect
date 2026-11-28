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

const hostedUrl = process.env.REDACTBAY_URL;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const PREFIX = '/__hosted-probe/';
const LOOPBACK = new Set(['localhost', '127.0.0.1']);
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript' };
const outDir = mkdtempSync(join(tmpdir(), 'hosted-probe-'));

test.skip(!hostedUrl && !(authHost && firestoreHost), 'Set REDACTBAY_URL, or run inside `firebase emulators:exec --only auth,firestore`.');

// The probe page is fulfilled by the test and has no address, so Chromium treats it as public and
// refuses its calls to the emulators on loopback.
test.use({ launchOptions: { args: ['--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] } });

test.beforeAll(async () => {
  await build({
    configFile: false, logLevel: 'warn', base: PREFIX, envDir: fileURLToPath(new URL('../../..', import.meta.url)),
    root: fileURLToPath(new URL('./hosted', import.meta.url)),
    build: { outDir, emptyOutDir: true, rollupOptions: { input: 'probe.html' } },
  });
});

/** One device: its own storage and anonymous identity, with the probe page served on the app's origin. */
async function device(browser: Browser, origin: string, width = 1440): Promise<BrowserContext> {
  const context = await browser.newContext({ serviceWorkers: 'block', baseURL: origin, viewport: { width, height: width < 600 ? 844 : 900 } });
  if (!hostedUrl) {
    await context.addInitScript(([auth, firestore]) => {
      // Debug mode keeps App Check from loading reCAPTCHA; its token exchange is refused below and the emulators ignore App Check.
      Object.assign(globalThis, {
        __FIREBASE_DEFAULTS__: { emulatorHosts: { auth, firestore } }, FIREBASE_APPCHECK_DEBUG_TOKEN: 'emulator-only',
      });
    }, [authHost!, firestoreHost!].map((host) => host.replace('127.0.0.1', 'localhost')));
    // Nothing may reach the real project. Loopback is left unrouted: intercepting it breaks the emulators' CORS.
    await context.route((url) => !LOOPBACK.has(url.hostname), (route) => route.abort());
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

async function probe<T>(page: Page, call: 'seed' | 'join', arg?: string): Promise<T> {
  await page.goto(`${PREFIX}probe.html`);
  await expect(page).toHaveTitle('ready');
  return page.evaluate(([name, value]) => (globalThis as any).probe[name](value), [call, arg] as const);
}

interface Demo { network: Page; tech: Page; demoId: string; open(page: Page, screen: string, code?: string): Promise<unknown> }

/** The owner device seeds a fresh sandbox (network admin and owner technician); a second device joins it with a code. */
async function demo(browser: Browser, baseURL: string | undefined): Promise<Demo> {
  const origin = hostedUrl ? new URL(hostedUrl).origin : baseURL!;
  const network = await (await device(browser, origin)).newPage();
  const tech = await (await device(browser, origin, 390)).newPage();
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
  test.setTimeout(180_000);
  const { network, tech, open } = await demo(browser, baseURL);

  await test.step('both roles open their own screens on the shared sandbox', async () => {
    await open(network, 'network/queue');
    await expect(network.getByRole('heading', { name: 'Cases & claims', level: 1 })).toBeVisible();
    await expect(queueRow(network, 'C-2291')).toContainText('STOP');
    await open(tech, 'tech/today');
    await expect(tech.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();
    await expect(tech.getByText('4 visits', { exact: false })).toBeVisible();
  });

  await test.step('D1 heat pump C-2284: repair steps, outcome and the part used from the van', async () => {
    await open(tech, 'tech/decision', 'C-2284');
    await expect(tech.getByText('FA-104')).toBeVisible();
    await tech.getByRole('checkbox', { name: 'Switch off the unit and the main breaker' }).check();
    await tech.getByRole('checkbox', { name: 'Wait 5 minutes for the fan to stop' }).check();
    const steps = tech.getByRole('checkbox', { name: /^(Remove the side panel|Brush and rinse|Check the fan|Restore power)/ });
    await expect(steps).toHaveCount(4);
    for (let i = 0; i < 4; i++) await steps.nth(i).check();
    await tech.getByRole('button', { name: 'Save: Fixed on first visit' }).click();
    await expect(tech.getByRole('heading', { name: 'Close visit', level: 1 })).toBeVisible();
    await expect(tech.getByText('1 from van · Restock')).toBeVisible();
    await tech.getByRole('button', { name: 'Close visit' }).click();
    await expect(tech.getByRole('heading', { name: 'Visit closed', level: 1 })).toBeVisible();
    // A reload reads the closed visit back from Firestore, not from the screen's memory.
    await tech.reload();
    await expect(tech.getByRole('heading', { name: 'Visit closed', level: 1 })).toBeVisible();
    await expect(tech.getByText('AW9-HC-01')).toBeVisible();
    await expect(tech.getByText('Fixed on first visit')).toBeVisible();
    await evidence(tech, 'd1-tech-visit-closed-390');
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
    await evidence(tech, 'd2-tech-messages-request-390');
  });

  await test.step('D3 Halvorn C-2291: STOP, claim sent, and the network queue shows it submitted', async () => {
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
  });

  await test.step('missing evidence C-2290: the technician sees what to collect, the network sees the case returned', async () => {
    await open(tech, 'tech/decision', 'C-2290');
    await expect(tech.getByText('Collect missing evidence')).toBeVisible();
    await expect(tech.getByText('nameplate photo')).toBeVisible();
    await expect(tech.getByText('commissioning record')).toBeVisible();
    await expect(queueRow(network, 'C-2290')).toContainText('Missing photo');
  });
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

// Steps of D1–D3 whose screens are not in MOJE-114-next yet; each becomes a step above when its screen lands.
test.fixme('D1 starts from a new photo: capture, check, mask and approval produce the case (T4, MOJE-316)', () => {});
test.fixme('D1–D3 decisions come from a live model with a recorded source, time and bytes (decision call after approval)', () => {});
test.fixme('D2 the network answers the espresso review and the reply returns to the case (N2 MOJE-305)', () => {});
test.fixme('D2 the espresso visit goes on site and the gasket is used from the van (no arrival action on any screen)', () => {});
test.fixme('D3 the warranty desk decides the Halvorn claim and the status returns to the technician (N3 MOJE-306)', () => {});
