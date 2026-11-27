import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const tabs = ['Today', 'Customers', 'Capture', 'Messages', 'Profile'];
const caseId = 'field-visit-303';
const note = 'The circulation pump stops after a long defrost cycle.';
let server: ViteDevServer;
let origin: string;
let cacheDir: string;

// Mount the real shell with a known count while the normal app tests below exercise its router.
const fixture = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><div id="shell"></div><script type="module">
  import { mount, createRawSnippet } from 'svelte';
  import Shell from '/src/screens/tech/_shell/TechShell.svelte';
  import '/src/app.css';
  import '/src/ui/tokens.css';
  mount(Shell, { target: document.querySelector('#shell'), props: {
    path: '/tech/today', pendingCaseCount: 123,
    children: createRawSnippet(() => ({ render: () => '<section><h1>Today</h1><h2>North service workshop · circulation pump commissioning and inspection</h2><p role="alert">The latest visit could not be loaded.</p></section>' }))
  } });
</script></body></html>`;

test.beforeAll(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'tech-shell-vite-'));
  server = await createServer({
    cacheDir,
    server: { host: '127.0.0.1', port: 0, hmr: false },
    plugins: [{
      name: 'shell-acceptance-fixture',
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url !== '/shell-fixture.html') return next();
          try {
            const html = await vite.transformIndexHtml(req.url, fixture);
            res.setHeader('Content-Type', 'text/html');
            res.end(html);
          } catch (error) { next(error); }
        });
      },
    }],
  });
  await server.listen();
  origin = server.resolvedUrls!.local[0];
});

test.afterAll(async () => {
  await server?.close();
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});

test('each tab opens Capture in one tap and keeps the same device draft offline', async ({ page, context }) => {
  const draftPage = new URL('src/lib/drafts/dev.html?case=' + caseId, origin).href;
  await page.goto(draftPage);
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.getByRole('button', { name: 'Take photo' }).click();
  await expect(page.getByAltText('Draft photo')).toBeVisible();
  const photo = await page.getByAltText('Draft photo').getAttribute('data-bytes');
  await page.getByLabel('Note').fill(note);
  await expect(page.getByRole('status')).toHaveText('Saved on this device');
  await page.goto(new URL('?case=' + caseId + '#/tech/today', origin).href);

  const navigation = page.getByRole('navigation', { name: 'Technician' });
  const capture = navigation.getByRole('link', { name: 'Capture', exact: true });
  await expect(capture).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: 'Offline' })).toBeVisible();
  for (const tab of tabs) {
    const link = navigation.getByRole('link', { name: tab, exact: true });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await capture.click();
    await expect(page).toHaveURL(new URL('?case=' + caseId + '#/tech/capture', origin).href);
    await expect(capture).toHaveAttribute('aria-current', 'page');
  }

  await context.setOffline(false);
  await page.goto(draftPage);
  await expect(page.getByLabel('Note')).toHaveValue(note);
  await expect(page.getByAltText('Draft photo')).toHaveAttribute('data-bytes', photo!);
});

test('the shell respects role permissions after switching roles', async ({ page }) => {
  await page.goto('/#/tech/profile');
  await page.getByText(/^Role: /).click();
  await page.getByRole('radio', { name: /^Warehouse/ }).check();
  const nav = page.getByRole('navigation', { name: 'Technician' });
  await expect(nav.getByRole('link', { name: 'Capture' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
});

for (const width of [390, 1440]) {
  test(`a three-digit queue and a visit error leave Capture reachable at ${width}px`, async ({ page, context }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(new URL('shell-fixture.html', origin).href);
    await expect(page.getByText('123 cases waiting to send')).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByRole('status')).toContainText('Offline');
    await expect(page.getByRole('status')).toContainText('123 cases waiting to send');
    await expect(page.getByRole('alert')).toBeVisible();
    const links = page.getByRole('navigation', { name: 'Technician' }).getByRole('link');
    const capture = links.nth(2);
    await expect(capture).toHaveAccessibleName('Capture');
    await expect(capture).toBeInViewport({ ratio: 1 });
    const bounds = (await capture.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(56);
    expect(bounds.height).toBeGreaterThanOrEqual(56);
    expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await capture.click({ trial: true });
    await page.evaluate(() => document.fonts.ready);
    await testInfo.attach(`shell-${width}`, { body: await page.screenshot(), contentType: 'image/png' });
  });
}
