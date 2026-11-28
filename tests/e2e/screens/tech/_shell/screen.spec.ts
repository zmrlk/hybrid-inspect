import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

import { implementedTitles } from '../../../routeCatalog';

const tabs = implementedTitles('tech', ['today', 'customers', 'capture', 'messages', 'profile']);
const caseId = 'field-visit-303';
const note = 'The circulation pump stops after a long defrost cycle.';

test('Messages counts incoming unread replies and remembers when the technician reads a case', async ({ page }) => {
  await page.goto('/?case=C-2284#/tech/today');
  const messages = page.getByRole('navigation', { name: 'Technician' }).getByRole('link', { name: /^Messages/ });
  await expect(messages).toHaveAccessibleName('Messages 1 unread');
  await expect(messages.getByText('1', { exact: true })).toBeVisible();
  await messages.click();
  await expect(page.getByRole('list', { name: 'Conversation' })).toContainText('Procedure FA-104 confirmed');
  await expect(messages).toHaveText('Messages');
  await page.goto('/?case=C-2284#/tech/today');
  await page.reload();
  await expect(messages).toHaveText('Messages');
  await expect(messages).toHaveAccessibleName('Messages');
});
let server: ViteDevServer;
let origin: string;
let cacheDir: string;

test.beforeAll(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'tech-shell-vite-'));
  server = await createServer({
    cacheDir,
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await server.listen();
  origin = server.resolvedUrls!.local[0];
});

test.afterAll(async () => {
  await server?.close();
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});

test('the shell leaves queue status to Today when an offline draft is approved or edited', async ({ page, context }) => {
  const editor = await context.newPage();
  await editor.goto(new URL('src/lib/drafts/dev.html?case=' + caseId, origin).href);
  await expect(editor.locator('body')).toHaveAttribute('data-ready', 'true');
  await page.goto(new URL('?case=' + caseId + '#/tech/today', origin).href);
  await context.setOffline(true);
  const queue = page.getByRole('status').filter({ hasText: 'waiting to send' });
  await expect(queue).toHaveCount(0);
  await editor.getByLabel('Note').fill(note);
  await expect(editor.getByRole('status')).toHaveText('Saved on this device');
  await expect(queue).toHaveCount(0);
  await editor.getByRole('button', { name: 'Approve' }).click();
  await expect(editor.locator('#approval')).toHaveText('Approved');
  await expect(queue).toHaveCount(0);
  await editor.getByLabel('Note').fill('The inspection was rescheduled.');
  await expect(editor.locator('#approval')).toHaveText('Not approved');
  await expect(queue).toHaveCount(0);
});

test('each tab opens a fresh case offline and the previous device draft stays saved', async ({ page, context }) => {
  await page.goto('/?case=' + caseId + '#/tech/capture');
  const openNote = () => page.getByRole('region', { name: 'Voice note' }).getByRole('button').first().click();
  await openNote();
  const field = page.getByRole('textbox', { name: 'Field note' });
  await expect(field).toBeEnabled();
  await context.setOffline(true);
  await page.getByLabel('Choose device photo').setInputFiles('public/demo/heat-pump/images/hp-03.png');
  await expect(page.getByAltText('Captured device')).toBeVisible();
  await field.fill(note);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  const ids = new Set([caseId]);
  const navigation = page.getByRole('navigation', { name: 'Technician' });
  const capture = navigation.getByRole('link', { name: 'Capture', exact: true });
  const selected = navigation.locator('[aria-current="page"]');
  for (const tab of tabs) {
    const link = navigation.getByRole('link', { name: new RegExp('^' + tab) });
    await link.click();
    await expect(selected).toHaveAccessibleName(new RegExp('^' + (tab === 'Capture' ? 'Today' : tab)));
    await capture.click();
    await expect(page).toHaveURL(/\?case=[0-9a-f-]{36}#\/tech\/capture$/);
    const id = new URL(page.url()).searchParams.get('case')!;
    expect(ids.has(id)).toBe(false);
    ids.add(id);
    await expect(selected).toHaveAccessibleName('Today');
    await expect(capture).toHaveCSS('outline-style', 'none');
    await openNote();
    await expect(field).toBeEnabled();
    await expect(field).toHaveValue('');
    await expect(page.getByAltText('Captured device')).toHaveCount(0);
  }
  await context.setOffline(false);
  await page.goto('/?case=' + caseId + '#/tech/capture');
  await openNote();
  await expect(field).toHaveValue(note);
  await expect(page.getByAltText('Captured device')).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`case steps select Today and Capture shows keyboard focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto('/?case=C-2284#/tech/decision');
    const nav = page.getByRole('navigation', { name: 'Technician' });
    const selected = nav.locator('a[aria-current="page"]');
    const capture = nav.getByRole('link', { name: 'Capture' });
    await expect(selected).toHaveAccessibleName('Today');
    await expect(capture).toHaveCSS('outline-style', 'none');
    await page.screenshot({ path: `test-results/case-navigation-${width}.png` });
    await nav.getByRole('link', { name: 'Customers' }).focus();
    await page.keyboard.press('Tab');
    await expect(capture).toBeFocused();
    await expect(capture).toHaveCSS('outline-style', 'solid');
    await nav.getByRole('link', { name: 'Today' }).click();
    await capture.click();
    await expect(selected).toHaveAccessibleName('Today');
    await expect(capture).toHaveCSS('outline-style', 'none');
  });
}

test('the shell respects role permissions after switching roles', async ({ page }) => {
  await page.goto('/#/network/queue');
  await page.getByText(/^Role: /).click();
  await page.getByRole('radio', { name: /^Warehouse/ }).check();
  await page.evaluate(() => { location.hash = '/tech/profile'; });
  const nav = page.getByRole('navigation', { name: 'Technician' });
  await expect(nav.getByRole('link', { name: 'Capture' })).toHaveCount(0);
  await expect(nav.locator('[aria-current]')).toHaveCount(implementedTitles('tech', ['profile']).length);
});

test('device station uses the full desktop area and keeps phone navigation at 390px', async ({ page }) => {
  await page.goto('/#/tech/device');
  const dock = page.getByRole('navigation', { name: 'Technician' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(dock).toBeHidden();
  expect(await page.getByRole('main').evaluate(el => el.clientWidth)).toBe(1440);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(dock.getByRole('link', { name: 'Capture' })).toBeInViewport();
});
