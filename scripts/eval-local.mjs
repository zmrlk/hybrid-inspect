// Runs /src/dev/eval.html in the test Chrome profile (see scripts/nano-profile.mjs) and writes
// docs/evidence/local-eval.json, or with --masked the masked re-check to docs/evidence/masked-recheck.json. Expects `npm run build` first and a downloaded on-device model.
import { spawn, execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const PROFILE = process.env.NANO_PROFILE ?? join(homedir(), '.local/share/icc/browser-profiles/hybrid-inspect');
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MASKED = process.argv.includes('--masked');
const OUT = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? (MASKED ? 'docs/evidence/masked-recheck.json' : 'docs/evidence/local-eval.json');
const APP_PORT = Number(process.env.APP_PORT ?? 4174);
const CDP_PORT = 9333;
const RUN_TIMEOUT_MS = 30 * 60_000;

function score(rows) {
  const ok = rows.filter((r) => r.got);
  const personal = rows.filter((r) => r.expected.privacy === 'PERSONAL_DATA');
  const same = (a, b) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
  return {
    cases: rows.length,
    onDevice: rows.filter((r) => r.origin === 'on_device').length,
    errors: rows.length - ok.length,
    photoCheckHits: ok.filter((r) => r.got.photoCheck === r.expected.photoCheck).length,
    privacyHits: ok.filter((r) => r.got.privacy === r.expected.privacy).length,
    personalDataCases: personal.length,
    personalDataMissed: personal.filter((r) => !r.got || r.got.privacy === 'CLEAN').map((r) => r.id),
    cleanFlagged: rows.filter((r) => r.expected.privacy === 'CLEAN' && r.got?.privacy === 'PERSONAL_DATA').map((r) => r.id),
    descriptionLeaksHidden: rows.filter((r) => r.got?.findings.some((f) => f.description.includes('[hidden]'))).map((r) => r.id),
    serialHits: ok.filter((r) => same(r.got.card.serialNumber, r.expectedCard.serialNumber)).length,
    medianMs: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
  };
}

function scoreMasked(rows) {
  const group = (mask) => rows.filter((r) => r.mask === mask);
  const hits = (list) => list.filter((r) => r.got === r.expected).length;
  return {
    correctMaskClean: `${hits(group('correct'))}/${group('correct').length}`,
    wrongMaskBlocked: `${hits(group('wrong'))}/${group('wrong').length}`,
    errors: rows.filter((r) => r.error).length,
    onDevice: rows.filter((r) => r.origin === 'on_device').length,
    misses: rows.filter((r) => r.got !== r.expected).map((r) => `${r.id}/${r.mask}/${r.pass}`),
  };
}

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
const chrome = spawn(CHROME, [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${CDP_PORT}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
try {
  await ready;
  await new Promise((r) => setTimeout(r, 4000));
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
  const page = browser.contexts()[0].pages()[0] ?? (await browser.contexts()[0].newPage());
  const requests = [];
  await page.goto(`http://localhost:${APP_PORT}/src/dev/eval.html${process.env.EVAL_QUERY ?? ''}`);
  page.on('request', (r) => requests.push(r.url()));
  await page.click(MASKED ? '#masked' : '#run');
  await page.waitForFunction(() => ['ok', 'error'].includes(document.getElementById('result').dataset.state), null, { timeout: RUN_TIMEOUT_MS, polling: 2000 });
  const text = await page.textContent('#result');
  if ((await page.getAttribute('#result', 'data-state')) !== 'ok') throw new Error(text);
  const rows = JSON.parse(text);
  const report = {
    at: new Date().toISOString(),
    commit: execSync('git rev-parse --short HEAD').toString().trim(),
    variant: process.env.EVAL_QUERY ?? '',
    chrome: browser.version(),
    summary: MASKED ? scoreMasked(rows) : score(rows),
    externalRequests: requests.filter((u) => !u.startsWith('data:') && !u.startsWith(`http://localhost:${APP_PORT}/`)),
    rows,
  };
  writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report.summary, null, 2), report.externalRequests);
  await browser.close();
} finally {
  chrome.kill();
  server.kill();
}
