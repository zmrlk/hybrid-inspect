import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { build } from 'vite';

// The probe view is not part of the app build, so it is built here and served on the app's origin:
// tabs share a sandbox only within one origin (BroadcastChannel today, the same rule as Firestore later).
const PREFIX = '/__two-roles/';
const outDir = mkdtempSync(join(tmpdir(), 'two-roles-'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

test.beforeAll(async () => {
  await build({
    configFile: false, logLevel: 'warn', base: PREFIX,
    root: fileURLToPath(new URL('./two-roles', import.meta.url)),
    build: { outDir, emptyOutDir: true, rollupOptions: { input: 'probe.html' } },
  });
});

async function serveProbe(context: BrowserContext) {
  await context.route(`**${PREFIX}**`, (route) => {
    const file = normalize(new URL(route.request().url()).pathname.slice(PREFIX.length));
    if (file.startsWith('..')) return route.fulfill({ status: 404 });
    try {
      return route.fulfill({ body: readFileSync(join(outDir, file)), contentType: TYPES[extname(file)] ?? 'application/octet-stream' });
    } catch {
      return route.fulfill({ status: 404 });
    }
  });
}

async function openRole(context: BrowserContext, demo: string, role: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(`${PREFIX}probe.html?demo=${demo}&role=${role}`);
  await expect(page.getByRole('heading', { level: 1 })).not.toBeEmpty();
  return page;
}

const caseId = (page: Page) => page.locator('#case-id');
const replies = (page: Page) => page.getByRole('list', { name: 'Replies' }).getByRole('listitem');

test('case and reply pass between technician and network tabs without reload', async ({ context }) => {
  await serveProbe(context);
  const tech = await openRole(context, 'int1_a', 'technician');
  const network = await openRole(context, 'int1_a', 'net_support');
  await expect(tech.getByRole('button', { name: 'Reply to latest case' })).toBeHidden();
  await expect(network.getByRole('button', { name: 'Create case' })).toBeHidden();

  await tech.getByRole('button', { name: 'Create case' }).click();
  await expect(caseId(tech)).toHaveText(/^case_probe_/);
  const id = (await caseId(tech).textContent())!;
  await expect(caseId(network)).toHaveText(id);
  await expect(tech.locator('#status')).toHaveText('Waiting for network');

  await network.getByRole('button', { name: 'Reply to latest case' }).click();
  await expect(replies(tech)).toHaveCount(1);
  await expect(replies(tech)).toHaveText(['Clean the heat exchanger first; the manual covers it.']);
  await expect(tech.locator('#status')).toHaveText('Answered by network');
  await expect(caseId(tech)).toHaveText(id);

  // Another sandbox in the same browser sees only its own case.
  const otherTech = await openRole(context, 'int1_b', 'technician');
  const otherNetwork = await openRole(context, 'int1_b', 'net_support');
  await otherTech.getByRole('button', { name: 'Create case' }).click();
  await expect(caseId(otherNetwork)).toHaveText(/^case_probe_/);
  await expect(caseId(otherNetwork)).not.toHaveText(id);
  await expect(replies(otherNetwork)).toHaveCount(0);
  await expect(caseId(network)).toHaveText(id);

  // A reopened network tab picks up the same case and reply; answering again does not add a reply.
  await network.close();
  const reopened = await openRole(context, 'int1_a', 'net_support');
  await expect(caseId(reopened)).toHaveText(id);
  await expect(replies(reopened)).toHaveCount(1);
  await expect(reopened.locator('#status')).toHaveText('Answered by network');
  await reopened.getByRole('button', { name: 'Reply to latest case' }).click();
  await reopened.reload();
  await expect(caseId(reopened)).toHaveText(id);
  await expect(replies(reopened)).toHaveCount(1);
  await expect(replies(tech)).toHaveCount(1);
});
