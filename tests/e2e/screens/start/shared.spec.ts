/**
 * The start page creates a Firestore sandbox, pairs a second device with a code and resets the demo.
 * Two browser contexts are two devices with their own anonymous identity.
 * Run: `firebase emulators:exec --only auth,firestore --project carnet-c6be0 "npx playwright test screens/start/shared.spec.ts"`.
 * Without the emulators the file is skipped; it never reaches the real project.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const LOOPBACK = new Set(['localhost', '127.0.0.1']);

test.skip(!(authHost && firestoreHost), 'Run inside `firebase emulators:exec --only auth,firestore`.');

async function device(browser: Browser, width: number): Promise<Page> {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: width < 600 ? 844 : 900 } });
  await context.addInitScript(([auth, firestore]) => {
    // Debug mode keeps App Check from loading reCAPTCHA; the emulators ignore App Check.
    Object.assign(globalThis, {
      __FIREBASE_DEFAULTS__: { emulatorHosts: { auth, firestore } }, FIREBASE_APPCHECK_DEBUG_TOKEN: 'emulator-only',
    });
  }, [authHost!, firestoreHost!].map((host) => host.replace('127.0.0.1', 'localhost')));
  await context.route((url) => !LOOPBACK.has(url.hostname), (route) => route.abort());
  return context.newPage();
}

const sandboxOf = (page: Page) => new URL(page.url()).searchParams.get('sandbox');
const queueRow = (page: Page, code: string) =>
  page.getByRole('table').getByRole('row').filter({ has: page.getByRole('cell', { name: new RegExp('^' + code) }) });

test('the start page opens one sandbox for the network and a paired technician', async ({ browser }, info) => {
  test.setTimeout(180_000);
  const network = await device(browser, 1440);
  const tech = await device(browser, 390);

  await network.goto('/');
  await network.getByRole('button', { name: 'Open side-by-side demo' }).click();
  await expect(network).toHaveURL(/\?sandbox=[2-9A-Z]{12}(&case=[^#]+)?#\/network\/queue$/, { timeout: 60_000 });
  const demoId = sandboxOf(network)!;
  await expect(queueRow(network, 'C-2291')).toContainText('STOP');

  await network.goto(`/?sandbox=${demoId}#/`);
  await network.getByRole('button', { name: 'Pair second device (10-min join code)' }).click();
  const code = (await network.getByText(new RegExp(`^${demoId}-[2-9A-Z]{12}$`)).textContent())!;
  await network.screenshot({ path: info.outputPath('start-owner-paired-1440.png'), fullPage: true, animations: 'disabled' });

  await tech.goto('/');
  await tech.getByLabel('Join code').fill(code.toLowerCase());
  await tech.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(tech).toHaveURL(new RegExp(`\\?sandbox=${demoId}(&case=[^#]+)?#/tech/today$`));
  await expect(tech.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible();

  // The joined device starts the STOP case from its own start page; the network queue updates without a reload.
  await network.goto(`/?sandbox=${demoId}#/network/queue`);
  await expect(queueRow(network, 'C-2291')).toBeVisible();
  await tech.goto(`/?sandbox=${demoId}#/`);
  await expect(tech.getByRole('button', { name: /Pair second device/ })).toHaveCount(0);
  await tech.getByRole('link', { name: 'C-2291 · Halvorn HX-850' }).click();
  await expect(tech.getByText('STOP · Rule SR-04', { exact: false })).toBeVisible();
  await tech.getByRole('button', { name: 'Send STOP claim' }).click();
  await expect(tech.getByRole('status').filter({ hasText: 'Review requested' })).toBeVisible();
  await tech.goto(`/?sandbox=${demoId}&case=C-2291#/tech/close`);
  await tech.getByRole('checkbox', { name: 'Parts needed · Second visit' }).check();
  await tech.getByRole('button', { name: 'Close visit' }).click();
  await tech.getByRole('button', { name: 'Send warranty claim' }).click();
  await expect(queueRow(network, 'C-2291')).toContainText('Submitted');

  // Reset moves the owner to a fresh sandbox with the opening state.
  await network.goto(`/?sandbox=${demoId}#/`);
  await network.getByRole('button', { name: 'Reset demo' }).click();
  await expect(network).toHaveURL(new RegExp(`\\?sandbox=(?!${demoId})[2-9A-Z]{12}(&case=[^#]+)?#/network/queue$`), { timeout: 60_000 });
  expect(sandboxOf(network)).not.toBe(demoId);
  await expect(queueRow(network, 'C-2291')).toContainText('STOP');
  await expect(queueRow(network, 'C-2291')).not.toContainText('Submitted');
});

test('a wrong join code says so and keeps the start page', async ({ browser }, info) => {
  const tech = await device(browser, 390);
  await tech.goto('/');
  await tech.getByLabel('Join code').fill('NOPE');
  await tech.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(tech.getByText('Invalid join code.')).toBeVisible();
  await expect(tech.getByRole('button', { name: 'Open side-by-side demo' })).toBeEnabled();
  await tech.screenshot({ path: info.outputPath('start-join-error-390.png'), fullPage: true, animations: 'disabled' });
});

for (const width of [390, 1440]) {
  test('jury starts the washer job at Add customer and resets at ' + width, async ({ browser }, info) => {
    test.setTimeout(150_000);
    const page = await device(browser, width);
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    await page.goto('/');
    await expect(page.getByText('Manual mode', { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('jury-start-' + width + '.png'), fullPage: true });
    await button('Try the demo').click();
    await expect(page).toHaveURL(/jury=wv-01&demo=fixture(&case=[^#]+)?#\/tech\/customers$/, { timeout: 60_000 });
    const first = sandboxOf(page);
    expect(first).toBeTruthy();
    await page.screenshot({ path: info.outputPath('jury-customers-' + width + '.png'), fullPage: true });
    await button('Add customer').click();
    await page.getByLabel('Customer name').fill('Ari Sample');
    await button('Save customer').click();
    await button('Add device').click();
    await page.getByRole('radio', { name: /WV-7/ }).click();
    await expect(page.getByText('Velqorvex WV-7', { exact: true })).toBeVisible();
    await page.getByLabel('Serial number (optional)').fill('WV7-25-04417');
    await button('Save device').click();
    await page.getByRole('link', { name: 'Capture', exact: true }).click();
    await button('Choose customer device').click();
    await page.getByRole('button', { name: /Ari Sample.*WV7-25-04417/ }).click();
    const sample = page.getByRole('button', { name: /Does not drain, E21, water left in the drum/ }).first();
    await expect(sample).toBeVisible();
    await page.screenshot({ path: info.outputPath('jury-sample-' + width + '.png'), fullPage: true, animations: 'disabled' });
    await sample.click();
    await expect(page.getByText(/New customer, washing machine does not drain/)).toBeVisible();
    await page.screenshot({ path: info.outputPath('jury-capture-' + width + '.png'), fullPage: true });
    await page.getByRole('link', { name: 'Fill card manually' }).click();
    await expect(page.getByText('WV-7 · WV7-25-04417', { exact: true })).toBeVisible();
    await page.goto(page.url().replace(/#.*$/, '#/'));
    await button('Reset demo').click();
    await expect(page).toHaveURL(/#\/tech\/customers$/, { timeout: 60_000 });
    expect(sandboxOf(page)).not.toBe(first);
    await page.context().close();
  });
}
