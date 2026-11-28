import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';
import { caseCode } from '../../../../../src/lib/format/caseCode';

const firstCase = 'C-2284';
const probe = new URL('../../../integration/two-roles/probe.ts', import.meta.url);
let script: string;

// A registered service worker answers navigations before page.route, so the probe page would get the app shell.
test.use({ serviceWorkers: 'block' });

test.beforeAll(async () => {
  const result = await build({
    configFile: false, logLevel: 'error',
    build: { write: false, lib: { entry: fileURLToPath(probe), name: 'probe', formats: ['iife'] } },
  });
  const bundle = Array.isArray(result) ? result[0] : result;
  if (!('output' in bundle)) throw new Error('Missing two-role probe bundle.');
  script = bundle.output[0].code;
});

async function openProbe(page: Page, role: 'technician' | 'net_support') {
  const body = readFileSync(new URL('probe.html', probe), 'utf8').replace(/<script[^>]*><\/script>/, '');
  await page.route((url) => url.pathname === '/__two_roles', (route) => route.fulfill({ contentType: 'text/html', body }));
  await page.goto('/__two_roles?demo=local&role=' + role);
  await page.addScriptTag({ content: script });
}

test('a network reply and status reach the selected case without leaking into the next conversation', async ({ page, context }) => {
  await page.goto('/?case=' + firstCase + '#/tech/messages');
  await expect(page.getByLabel('Reply', { exact: true })).toBeVisible();
  const peer = await context.newPage();
  await openProbe(peer, 'technician');
  await peer.getByRole('button', { name: 'Create case' }).click();
  await expect(peer.locator('#case-id')).toHaveText(/^case_probe_/);
  const caseId = (await peer.locator('#case-id').innerText()).trim();
  await page.getByRole('button', { name: new RegExp(caseCode({ id: caseId })) }).click();
  await openProbe(peer, 'net_support');
  await expect(peer.locator('#case-id')).toHaveText(caseId);
  await peer.getByRole('button', { name: 'Reply to latest case' }).click();
  const conversation = page.getByRole('list', { name: 'Conversation' });
  await expect(conversation).toContainText('Clean the heat exchanger first');
  await expect(conversation).toContainText('Answered by network');
  await page.getByLabel('Reply', { exact: true }).fill('Filter checked.');
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(peer.getByRole('list', { name: 'Replies' })).toContainText('Filter checked.');
  await page.getByRole('button', { name: new RegExp(firstCase) }).click();
  await expect(conversation).toContainText('Procedure FA-104 confirmed');
  await expect(conversation).not.toContainText('Clean the heat exchanger first');
  await expect(conversation).not.toContainText('Filter checked.');
});

test('the export contact check and connection loss leave the draft editable after navigation and reload', async ({ page, context }, testInfo) => {
  const url = '/?case=' + firstCase + '#/tech/messages';
  await page.goto(url);
  const reply = page.getByLabel('Reply', { exact: true });
  const send = page.getByRole('button', { name: 'Send reply' });
  const messages = page.getByRole('list', { name: 'Conversation' }).getByRole('listitem');
  await expect(messages.first()).toBeVisible();
  const seeded = await messages.count();
  await reply.fill('Pressure stayed below the commissioning range after the inlet filter was replaced. Send the follow-up reading to bench@example.invalid.');
  await send.click();
  await expect(page.getByRole('alert')).toContainText('Remove the email');
  await expect(messages).toHaveCount(seeded);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await send.scrollIntoViewIfNeeded();
    await expect(send).toBeInViewport({ ratio: 1 });
    const path = testInfo.outputPath('contact-check-' + width + '.png');
    await page.screenshot({ path });
    await testInfo.attach('contact-check-' + width, { path, contentType: 'image/png' });
  }
  await reply.fill('Pressure reading attached to the service card.');
  await context.setOffline(true);
  await send.click();
  await expect(page.getByRole('alert')).toContainText('offline');
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('link', { name: 'Messages', exact: true }).click();
  await expect(reply).toHaveValue('Pressure reading attached to the service card.');
  await context.setOffline(false);
  await page.reload();
  await expect(reply).toHaveValue('Pressure reading attached to the service card.');
  await send.click();
  await expect(messages).toHaveCount(seeded + 1);
  await expect(reply).toHaveValue('');
});
