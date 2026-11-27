// Runs the /src/dev/nano.html probe in real Chrome with a dedicated test profile.
// Chrome is spawned directly and attached over CDP because Playwright's default switches
// (--disable-component-update, --disable-background-networking, OptimizationHints off)
// can block the Gemini Nano download.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const PROFILE = process.env.NANO_PROFILE ?? join(homedir(), '.local/share/icc/browser-profiles/hybrid-inspect');
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_PORT = Number(process.env.APP_PORT ?? 4174);
const CDP_PORT = 9333;
const DOWNLOAD_TIMEOUT_MS = 45 * 60_000;
const PROBE_TIMEOUT_MS = 5 * 60_000;
// Chrome 158 flag names; older names are migrated or dropped by Chrome on start.
const FLAGS = ['prompt-api@1', 'prompt-api-multimodal-input@1'];
const GEMINI_HOSTS = /generativelanguage|firebasevertexai|aiplatform|firebaseml/;

function enableFlags() {
  mkdirSync(PROFILE, { recursive: true });
  const file = join(PROFILE, 'Local State');
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  state.browser ??= {};
  const current = (state.browser.enabled_labs_experiments ?? []).filter(
    (f) => !FLAGS.some((wanted) => f.split('@')[0] === wanted.split('@')[0]),
  );
  state.browser.enabled_labs_experiments = [...current, ...FLAGS];
  writeFileSync(file, JSON.stringify(state));
}

const log = (...a) => console.error(new Date().toISOString().slice(11, 19), ...a);

async function waitForState(page, timeout) {
  await page.waitForFunction(() => ['ok', 'error'].includes(document.getElementById('result').dataset.state), null, {
    timeout,
    polling: 1000,
  });
  return { state: await page.getAttribute('#result', 'data-state'), text: await page.textContent('#result') };
}

enableFlags();
// A busy port must fail the run: otherwise the page could load another worktree's preview.
function startPreview(port) {
  const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const ready = new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => d.toString().includes(`:${port}`) && resolve());
    server.on('exit', (code) => reject(new Error(`vite preview on port ${port} exited with ${code}`)));
  });
  return { server, ready };
}

const { server, ready } = startPreview(APP_PORT);
const chrome = spawn(CHROME, [
  `--user-data-dir=${PROFILE}`,
  `--remote-debugging-port=${CDP_PORT}`,
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank',
], { stdio: 'ignore' });

let pageState;
const result = { at: new Date().toISOString(), profile: PROFILE, flags: FLAGS };
try {
  await ready;
  await new Promise((r) => setTimeout(r, 4000));
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
  result.chrome = browser.version();
  const page = browser.contexts()[0].pages()[0] ?? (await browser.contexts()[0].newPage());
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  result.console = [];
  page.on('console', (m) => result.console.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => result.console.push(`pageerror: ${e.message}`));

  pageState = () => page.evaluate(() => ({
    url: location.href,
    api: document.getElementById('api')?.textContent,
    availability: document.getElementById('availability')?.textContent,
    result: document.getElementById('result')?.textContent,
  }));
  await page.goto(`http://localhost:${APP_PORT}/src/dev/nano.html`);
  await page.waitForFunction(() => document.getElementById('availability').textContent !== '', null, { timeout: 5 * 60_000 });
  result.api = await page.textContent('#api');
  result.availabilityBefore = await page.textContent('#availability');
  log('api', result.api, 'availability', result.availabilityBefore);

  if (result.api === 'present' && result.availabilityBefore !== 'unavailable') {
    const progress = setInterval(async () => log('download', await page.getAttribute('#progress', 'value').catch(() => '?')), 30_000);
    await page.click('#prepare');
    result.prepare = await waitForState(page, DOWNLOAD_TIMEOUT_MS);
    clearInterval(progress);
    result.availabilityAfter = await page.textContent('#availability');
    log('prepare', result.prepare.state, 'availability', result.availabilityAfter);

    for (const probe of ['text', 'image']) {
      const before = requests.length;
      await page.evaluate(() => (document.getElementById('result').dataset.state = 'running'));
      await page.click(`#${probe}`);
      result[probe] = await waitForState(page, PROBE_TIMEOUT_MS);
      result[probe].geminiRequests = requests.slice(before).filter((u) => GEMINI_HOSTS.test(u));
      result[probe].pageRequests = requests.slice(before).filter((u) => !u.startsWith('data:'));
      log(probe, result[probe].state);
    }
  }
  await browser.close();
} catch (e) {
  result.error = String(e);
  result.pageState = await pageState?.().catch(() => undefined);
} finally {
  chrome.kill();
  server.kill();
}
console.log(JSON.stringify(result, null, 2));
