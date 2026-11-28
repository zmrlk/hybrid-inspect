import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

import { implementedTitles } from '../../../routeCatalog';

const sections = implementedTitles('network', ['queue', 'devices', 'partners', 'library', 'parts', 'metrics', 'admin']);

async function sandboxIdentity(page: Page) {
  return page.evaluate(async (modulePath) => {
    const { useApp }: typeof import('../../../../../src/app/context.svelte') = await import(modulePath);
    const app = useApp();
    return { uid: app.session.uid, demo: app.session.demoId, repo: app.repo.demoId, caseId: app.activeCaseId };
  }, '/src/app/context.svelte.ts');
}

for (const width of [1440, 390]) {
  test(`network sections and current page at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Service network', exact: true }).click();
    const menu = page.getByRole('navigation', { name: width === 390 ? 'Service network menu' : 'Service network', exact: true });
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu.getByRole('link')).toHaveText(sections);
    await expect(menu.locator('a[aria-current="page"]')).toHaveText('Cases & claims');
    await expect(menu.getByRole('link').last()).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('menu.png') });
    const last = menu.getByRole('link').last();
    const destination = await last.getAttribute('href');
    await last.click();
    await expect(page).toHaveURL(url => url.hash === destination);
    await expect(page.getByRole('dialog')).toBeHidden();
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu.locator('a[aria-current="page"]')).toHaveText(sections[sections.length - 1]);
    if (width === 390) {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
    }
  });
}

test.describe('sandbox membership', () => {
  let server: ViteDevServer;
  let sandboxUrl: string;

  test.beforeAll(async ({}, workerInfo) => {
    // Serve the same app with contract identities supplied by the test, including on reload.
    server = await createServer({
      cacheDir: workerInfo.project.outputDir + '/member-vite-cache-' + workerInfo.workerIndex,
      optimizeDeps: { entries: ['tests/e2e/screens/network/_shell/sandbox-entry.ts'] },
      server: { host: '127.0.0.1', port: 0, strictPort: true, hmr: false },
      plugins: [{
        name: 'sandbox-test-entry',
        transformIndexHtml: {
          order: 'pre',
          handler: html => html.replace('/src/main.ts', '/tests/e2e/screens/network/_shell/sandbox-entry.ts'),
        },
      }],
    });
    await server.listen();
    sandboxUrl = server.resolvedUrls!.local[0];
  });

  test.afterAll(async () => { await server?.close(); });

  test('owner switches both ways with only the two granted roles', async ({ page }) => {
    await page.exposeFunction('fixtureUser', () => 'uid_owner');
    await page.goto(sandboxUrl + '?case=case_heat_pump');
    await expect(page.getByRole('heading', { name: 'RedactBay', exact: true })).toBeVisible({ timeout: 15_000 });
    const identity = await sandboxIdentity(page);
    expect(identity).toEqual({ uid: 'uid_owner', demo: 'demo_jury_01', repo: 'demo_jury_01', caseId: 'case_heat_pump' });
    await page.getByRole('link', { name: 'Service network', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Service network', exact: true }).getByRole('link')).toHaveText(sections);
    await page.getByText(/^Role: /).click();
    await expect(page.getByRole('radio')).toHaveCount(2);
    await expect(page.getByRole('radio', { name: /^Administrator/ })).toBeChecked();
    // The role change navigates immediately and unmounts the radio group.
    await page.getByRole('radio', { name: /^Owner technician/ }).click();
    await expect(page).toHaveURL(/#\/tech\/today$/);
    await page.evaluate(() => { location.hash = '/tech/profile'; });
    await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeAttached();
    await expect(page.getByRole('group', { name: 'Role', exact: true })).toHaveCount(0);
    await page.evaluate(() => { location.hash = '/'; });
    await page.getByRole('link', { name: 'Service network', exact: true }).click();
    await expect(page.getByRole('navigation', { name: 'Service network', exact: true }).getByRole('link')).toHaveText(sections);
    expect(new URL(page.url()).searchParams.get('case')).toBe('case_heat_pump');
    expect(await sandboxIdentity(page)).toEqual(identity);
  });

  for (const width of [1440, 390]) {
    test(`direct link, reload and Back preserve membership at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      await page.exposeFunction('fixtureUser', () => 'uid_iphone');
      await page.goto(sandboxUrl + '?case=case_heat_pump#/network/dispatch');
      const restricted = page.getByRole('status').filter({ hasText: 'Access restricted' });
      await expect(restricted).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Visits and technicians' })).toBeVisible();
      await expect(page.getByText('Aurel Regional Service Centre for Heat Pumps, Espresso Systems and Industrial Pump Maintenance')).toBeInViewport();
      await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
      const recover = page.getByRole('link', { name: 'Choose workspace' });
      await expect(recover).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath('restricted.png') });

      expect(await sandboxIdentity(page)).toEqual({ uid: 'uid_iphone', demo: 'demo_jury_01', repo: 'demo_jury_01', caseId: 'case_heat_pump' });
      await expect(page.getByRole('radio')).toHaveCount(0);
      await page.reload();
      await expect(restricted).toBeVisible();
      await recover.click();
      await page.getByRole('link', { name: 'Technician', exact: true }).click();
      await expect(page).toHaveURL(/#\/tech\/today$/);
      await page.goBack();
      await page.goBack();
      await expect(restricted).toBeVisible();

      // Technicians have the parts.read permission on their side. That alone cannot open a network route.
      await page.evaluate(() => { location.hash = '/network/parts'; });
      await expect(restricted).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Parts', exact: true })).toBeVisible();
    });
  }
});
