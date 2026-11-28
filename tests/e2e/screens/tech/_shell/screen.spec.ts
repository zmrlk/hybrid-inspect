import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const tabs = ['Today', 'Customers', 'Capture', 'Messages', 'Profile'];
const caseId = 'field-visit-303';
const note = 'The circulation pump stops after a long defrost cycle.';

test('Messages counts incoming unread replies and remembers when the technician reads a case', async ({ page }) => {
  await page.goto('/?case=C-2284#/tech/today');
  const messages = page.getByRole('navigation', { name: 'Technician' }).getByRole('link', { name: 'Messages', exact: true });
  await expect(messages).toHaveAccessibleDescription('1 unread');
  await expect(messages).toHaveText('Messages1');
  await messages.click();
  await expect(page.getByRole('list', { name: 'Conversation' })).toContainText('Procedure FA-104 confirmed');
  await expect(messages).toHaveText('Messages');
  await page.goto('/?case=C-2284#/tech/today');
  await page.reload();
  await expect(messages).toHaveText('Messages');
  await expect(messages).toHaveAccessibleDescription('');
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
  for (const tab of tabs) {
    const link = navigation.getByRole('link', { name: tab, exact: true });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await capture.click();
    await expect(page).toHaveURL(/\?case=[0-9a-f-]{36}#\/tech\/capture$/);
    const id = new URL(page.url()).searchParams.get('case')!;
    expect(ids.has(id)).toBe(false);
    ids.add(id);
    await expect(capture).toHaveAttribute('aria-current', 'page');
    await expect(field).toBeEnabled();
    await expect(field).toHaveValue('');
    await expect(page.getByAltText('Captured device')).toHaveCount(0);
  }
  await context.setOffline(false);
  await page.goto('/?case=' + caseId + '#/tech/capture');
  await expect(field).toHaveValue(note);
  await expect(page.getByAltText('Captured device')).toBeVisible();
});

test('detail screens keep their parent section selected', async ({ page }) => {
  await page.goto('/#/tech/case');
  const selected = page.getByRole('navigation', { name: 'Technician' }).locator('a[aria-current="page"]');
  await expect(selected).toHaveAccessibleName('Today');
  await page.goto('/#/tech/mask');
  await expect(selected).toHaveAccessibleName('Capture');
});

test('the shell respects role permissions after switching roles', async ({ page }) => {
  await page.goto('/#/tech/profile');
  await page.getByText(/^Role: /).click();
  await page.getByRole('radio', { name: /^Warehouse/ }).check();
  const nav = page.getByRole('navigation', { name: 'Technician' });
  await expect(nav.getByRole('link', { name: 'Capture' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
});
