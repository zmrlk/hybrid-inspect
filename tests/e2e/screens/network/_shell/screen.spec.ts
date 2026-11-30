import { expect, test, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

import { walkthroughRecords } from './walkthrough';
import { implementedTitles } from '../../../routeCatalog';

const sections = implementedTitles('network', ['queue', 'dispatch', 'devices', 'partners', 'library', 'parts', 'metrics', 'admin']);

// The number follows the section title when its repository subscription has delivered data.
const sectionText = (title: string) => new RegExp('^\\s*' + title + '(?:\\s*\\d+)?\\s*$');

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
    await page.getByRole('link', { name: /^Service network\b/i }).click();
    const menu = page.getByRole('navigation', { name: width === 390 ? 'Service network menu' : 'Service network', exact: true });
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu.getByRole('link')).toHaveText([...sections, 'How it works'].map(sectionText));
    await expect(menu.locator('a[aria-current="page"]')).toHaveText(sectionText('Cases & claims'));
    await expect(menu.getByRole('link').last()).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('menu.png') });
    const last = menu.locator('a[href^="#/network/"]').last();
    const destination = await last.getAttribute('href');
    await last.click();
    await expect(page).toHaveURL(url => url.hash === destination);
    await expect(page.getByRole('dialog')).toBeHidden();
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(menu.locator('a[aria-current="page"]')).toHaveText(sectionText(sections[sections.length - 1]));
    if (width === 390) {
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
    }
  });
}

test('N04 rail follows the active network role and counts visible records', async ({ page }, info) => {
  const seed = await walkthroughRecords();
  const networkId = seed.networks![0].id;
  const cases = seed.cases!.length;
  const devices = seed.devices!.filter(d => d.networkId === networkId).length;
  const library = seed.docLibrary!.filter(d => d.networkId === networkId && d.status === 'verified').length;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?case=C-2291#/network/queue');
  const menu = page.getByRole('navigation', { name: 'Service network', exact: true });
  const link = (section: string) => menu.locator('a[href="#/network/' + section + '"]');
  const role = page.locator('summary').filter({ hasText: 'Role:' });
  const actAs = async (name: RegExp) => {
    await role.click();
    await page.getByRole('radio', { name }).check();
    await role.click();
  };
  await actAs(/^Administrator/);
  await expect(link('queue')).toHaveAccessibleName('Cases & claims ' + cases);
  await expect(link('devices')).toHaveAccessibleName('Devices ' + devices);
  await expect(link('library')).toHaveAccessibleName('Library ' + library);
  await expect(link('partners')).toHaveCount(0);
  await expect(link('parts')).toHaveCount(0);
  await link('devices').click();
  await expect(link('devices')).toHaveAttribute('aria-current', 'page');
  // The menu entry opens the device search even with a case in the address; only the case's link opens its device.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Devices');
  await page.screenshot({ path: info.outputPath('N04-administrator-1440.png') });

  await actAs(/^Knowledge engineer/);
  await expect(page.getByText('Access restricted', { exact: true })).toBeVisible();
  await expect(menu.getByRole('link')).toHaveText([sectionText('Library'), 'How it works']);
  await expect(link('library')).toHaveAccessibleName('Library ' + library);
  await expect(link('devices')).toHaveCount(0);
  await link('library').click();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
  await expect(link('library')).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: info.outputPath('N05-knowledge-engineer-1440.png') });
});

test('the role switcher changes the rail after entering the network from the start page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?case=C-2291#/');
  await page.getByRole('link', { name: /^Service network\b/i }).click();
  const menu = page.getByRole('navigation', { name: 'Service network', exact: true });
  const role = page.locator('summary').filter({ hasText: 'Role:' });
  await expect(role).toHaveText('Role: Administrator');
  await expect(menu.getByRole('link')).toHaveText([...sections, 'How it works'].map(sectionText));
  for (const [name, titles] of [['Knowledge engineer', ['Library']], ['Coordinator', ['Cases & claims', 'Visits and technicians', 'Devices']], ['Administrator', sections]] as const) {
    await role.click();
    await page.getByRole('radio', { name: new RegExp('^' + name) }).check();
    await role.click();
    await expect(role).toHaveText('Role: ' + name);
    await expect(menu.getByRole('link')).toHaveText([...titles, 'How it works'].map(sectionText));
  }
});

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
    await page.getByRole('link', { name: /^Service network\b/i }).click();
    await expect(page.getByRole('navigation', { name: 'Service network', exact: true }).getByRole('link')).toHaveText([...sections, 'How it works'].map(sectionText));
    await page.getByText(/^Role: /).click();
    await expect(page.getByRole('group', { name: 'Demo role', exact: true }).getByRole('radio')).toHaveCount(2);
    await expect(page.getByRole('radio', { name: /^Administrator/ })).toBeChecked();
    // The role change navigates immediately and unmounts the radio group.
    await page.getByRole('radio', { name: /^Owner technician/ }).click();
    await expect(page).toHaveURL(/#\/tech\/today$/);
    await page.evaluate(() => { location.hash = '/tech/profile'; });
    await expect(page.getByRole('heading', { name: 'Profile', exact: true })).toBeAttached();
    await expect(page.getByRole('group', { name: 'Role', exact: true })).toHaveCount(0);
    await page.evaluate(() => { location.hash = '/'; });
    await page.getByRole('link', { name: /^Service network\b/i }).click();
    await expect(page.getByRole('navigation', { name: 'Service network', exact: true }).getByRole('link')).toHaveText([...sections, 'How it works'].map(sectionText));
    expect(new URL(page.url()).searchParams.get('case')).toBe('case_heat_pump');
    expect(await sandboxIdentity(page)).toEqual(identity);
  });

  test('Library count updates when a document leaves the catalogue', async ({ page }) => {
    await page.exposeFunction('fixtureUser', () => 'uid_owner');
    await page.goto(sandboxUrl);
    await page.getByRole('link', { name: /^Service network\b/i }).click();
    const library = page.getByRole('navigation', { name: 'Service network', exact: true }).locator('a[href="#/network/library"]');
    const docs = await page.evaluate(async modulePath => {
      const { useApp }: typeof import('../../../../../src/app/context.svelte') = await import(modulePath);
      const { session, repo } = useApp();
      return (await repo.list('docLibrary', { networkId: session.membership.networkId })).filter(d => d.status === 'verified');
    }, '/src/app/context.svelte.ts');
    await expect(library).toHaveAccessibleName('Library ' + docs.length);
    await page.evaluate(async ({ modulePath, doc }) => {
      const { useApp }: typeof import('../../../../../src/app/context.svelte') = await import(modulePath);
      await useApp().repo.put('docLibrary', { ...doc, status: 'retired' });
    }, { modulePath: '/src/app/context.svelte.ts', doc: docs[0] });
    await expect(library).toHaveAccessibleName('Library ' + (docs.length - 1));
  });

  for (const width of [1440, 390]) {
    test(`direct link, reload and Back preserve membership at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 844 });
      await page.exposeFunction('fixtureUser', () => 'uid_iphone');
      await page.goto(sandboxUrl + '?case=case_heat_pump#/network/dispatch');
      const restricted = page.getByRole('status').filter({ hasText: 'Access restricted' });
      await expect(restricted).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Visits and technicians' })).toBeVisible();
      await expect(page.getByText('Tavmelby Regional Service Centre for Heat Pumps, Espresso Systems and Industrial Pump Maintenance')).toBeInViewport();
      await expect(page.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);
      const recover = page.getByRole('link', { name: 'Choose workspace' });
      await expect(recover).toBeInViewport();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath('restricted.png') });

      expect(await sandboxIdentity(page)).toEqual({ uid: 'uid_iphone', demo: 'demo_jury_01', repo: 'demo_jury_01', caseId: 'case_heat_pump' });
      await expect(page.getByRole('group', { name: 'Demo role', exact: true }).getByRole('radio')).toHaveCount(0);
      await page.reload();
      await expect(restricted).toBeVisible();
      await recover.click();
      await page.getByRole('link', { name: /^Technician\b/i }).click();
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
