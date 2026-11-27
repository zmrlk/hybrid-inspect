// Drives the real app (real gateway, Gemini Nano in the test Chrome profile) through case-03 and
// case-07 as a user would, and checks every request the page makes for two canaries: one appended
// to the photo bytes (image decoders ignore data after the PNG end chunk) and one in the note.
// The raw-photo canary must never leave the page; the note canary must not leave before the user
// approves the card. Writes docs/evidence/nano-flow.json. Expects `npm run build` first.
import { spawn, execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const PROFILE = process.env.NANO_PROFILE ?? join(homedir(), '.local/share/icc/browser-profiles/hybrid-inspect');
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_PORT = Number(process.env.APP_PORT ?? 4181);
const CDP_PORT = 9333;
// OFFLINE=1 cuts the page's network from the local review up to and including approval, as in the video.
const OFFLINE = process.env.OFFLINE === '1';
const CASES = (process.env.CASES ?? 'case-03,case-07').split(',');
const OUT = OFFLINE ? 'docs/evidence/nano-flow-offline.json' : 'docs/evidence/nano-flow.json';
const SHOTS = OFFLINE ? 'docs/evidence/nano-flow-offline' : 'docs/evidence/nano-flow';
const STEP_TIMEOUT_MS = 3 * 60_000;
const PHOTO_CANARY = 'CANARY-PHOTO-5b1e';
const NOTE_CANARY = 'CANARY-NOTE-9d42';
// Badge on case-07 in image pixels (1024x768), as used in docs/evidence/masked-recheck.md.
const BADGE = { x: 690, y: 80, width: 305, height: 205 };

const cases = JSON.parse(readFileSync('public/demo/cases.json', 'utf8'));

// The photo travels base64-encoded, so look for each canary at all three byte alignments.
function needles(canary) {
  return [canary, ...[0, 1, 2].map((pad) => Buffer.from('x'.repeat(pad) + canary).toString('base64').slice(4, -4))];
}

function watch(page) {
  const log = [];
  page.on('request', (r) => {
    if (/^(data|blob):/.test(r.url()) || r.url().startsWith(`http://localhost:${APP_PORT}/`)) return;
    const haystack = `${decodeURIComponent(r.url())}\n${r.postDataBuffer()?.toString('latin1') ?? ''}`;
    log.push({
      at: Date.now(),
      request: `${r.method()} ${r.url().split('?')[0]}`,
      photoCanary: needles(PHOTO_CANARY).some((n) => haystack.includes(n)),
      noteCanary: needles(NOTE_CANARY).some((n) => haystack.includes(n)),
    });
  });
  return log;
}

function startPreview(port) {
  const server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const ready = new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => d.toString().includes(`:${port}`) && resolve());
    server.on('exit', (code) => reject(new Error(`vite preview on port ${port} exited with ${code}`)));
  });
  return { server, ready };
}

async function visible(page, locator) {
  return locator.first().isVisible().catch(() => false);
}

async function runCase(page, id, shot) {
  const c = cases.find((x) => x.id === id);
  const steps = [];
  const step = (name, extra = {}) => steps.push({ name, at: Date.now(), ...extra });
  const log = watch(page);
  await page.goto(`http://localhost:${APP_PORT}/`);
  const photo = Buffer.concat([readFileSync(join('public', c.file)), Buffer.from(PHOTO_CANARY)]);
  await page.locator('input[type=file]').first().setInputFiles({ name: `${id}.png`, mimeType: 'image/png', buffer: photo });
  await page.locator('textarea').first().fill(`${c.note} ${NOTE_CANARY}`);
  if (OFFLINE) await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Review on this device' }).click();
  const approve = page.getByRole('button', { name: 'Approve card' });
  await approve.waitFor({ timeout: STEP_TIMEOUT_MS });
  const sources = async () => (await page.locator('[aria-label="AI sources"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  step('local review', { personalData: await visible(page, page.getByText('Personal data in the photo')), sources: await sources() });
  await page.screenshot({ path: `${shot}-1-review.png`, fullPage: true });

  if (await visible(page, page.getByRole('button', { name: 'Mask personal data' }))) {
    await page.getByRole('button', { name: 'Mask personal data' }).click();
    const canvas = page.getByLabel('Photo to redact');
    await canvas.waitFor();
    const box = await canvas.boundingBox();
    const sx = box.width / 1024, sy = box.height / 768;
    await page.mouse.move(box.x + BADGE.x * sx, box.y + BADGE.y * sy);
    await page.mouse.down();
    await page.mouse.move(box.x + (BADGE.x + BADGE.width) * sx, box.y + (BADGE.y + BADGE.height) * sy, { steps: 8 });
    await page.mouse.up();
    await page.screenshot({ path: `${shot}-2-mask.png`, fullPage: true });
    await page.getByRole('button', { name: 'Apply mask' }).click();
    await approve.waitFor({ timeout: STEP_TIMEOUT_MS });
    await page.waitForFunction(() => document.querySelector('[aria-label="AI sources"]')?.textContent?.includes('Re-check after masking'), null, { timeout: STEP_TIMEOUT_MS });
    step('re-check after masking', {
      stillPersonal: await visible(page, page.getByRole('button', { name: /I checked the masked photo/ })),
      sources: await sources(),
    });
    await page.screenshot({ path: `${shot}-3-recheck.png`, fullPage: true });
  }

  const beforeApproval = log.length;
  const approvedAt = Date.now();
  await approve.click();
  const send = page.getByRole('button', { name: 'Send and check warranty' });
  const alert = page.getByRole('alert');
  await Promise.race([send.waitFor({ timeout: STEP_TIMEOUT_MS }), alert.waitFor({ timeout: STEP_TIMEOUT_MS })]);
  const approved = await visible(page, send);
  step('approve card', { approved, error: approved ? null : await alert.innerText().catch(() => null), sources: await sources() });
  await page.screenshot({ path: `${shot}-4-approve.png`, fullPage: true });

  if (OFFLINE) {
    await page.context().setOffline(false);
    step('back online');
  }
  if (approved && !OFFLINE) {
    await send.click();
    await Promise.race([
      page.getByRole('button', { name: 'Save report as PDF' }).waitFor({ timeout: STEP_TIMEOUT_MS }),
      alert.waitFor({ timeout: STEP_TIMEOUT_MS }),
    ]).catch(() => {});
    const verdict = await visible(page, page.getByRole('button', { name: 'Save report as PDF' }));
    step('send and check warranty', { verdict, error: verdict ? null : await alert.innerText().catch(() => null), sources: await sources() });
    await page.screenshot({ path: `${shot}-5-result.png`, fullPage: true });
  }

  return {
    id,
    expected: c.expected,
    steps,
    requests: log,
    cloudAiBeforeApproval: log.slice(0, beforeApproval).filter((r) => /firebasevertexai|generativelanguage|aiplatform/.test(r.request)).map((r) => r.request),
    approvedAt,
    photoCanaryLeaks: log.filter((r) => r.photoCanary).map((r) => r.request),
    noteCanaryBeforeApproval: log.slice(0, beforeApproval).filter((r) => r.noteCanary).map((r) => r.request),
    noteCanaryAfterApproval: log.slice(beforeApproval).filter((r) => r.noteCanary).map((r) => r.request),
  };
}

mkdirSync(SHOTS, { recursive: true });
const { server, ready } = startPreview(APP_PORT);
const chrome = spawn(CHROME, [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${CDP_PORT}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' });
const report = { at: new Date().toISOString(), offline: OFFLINE, commit: execSync('git rev-parse --short HEAD').toString().trim(), cases: [] };
try {
  await ready;
  await new Promise((r) => setTimeout(r, 4000));
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
  report.chrome = browser.version();
  const page = browser.contexts()[0].pages()[0] ?? (await browser.contexts()[0].newPage());
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const id of CASES) {
    try {
      report.cases.push(await runCase(page, id, `${SHOTS}/${id}`));
    } catch (e) {
      await page.screenshot({ path: `${SHOTS}/${id}-error.png`, fullPage: true }).catch(() => {});
      report.cases.push({ id, error: String(e) });
    }
  }
  await browser.close();
} finally {
  chrome.kill();
  server.kill();
}
writeFileSync(OUT, JSON.stringify(report, null, 2) + '\n');
for (const c of report.cases) {
  console.log(c.id, c.error ?? '', JSON.stringify(c.steps?.map((s) => [s.name, s.personalData ?? s.stillPersonal ?? s.approved ?? s.verdict, s.error ?? ''])),
    'cloudAiBeforeApproval', c.cloudAiBeforeApproval, 'photoLeaks', c.photoCanaryLeaks, 'noteBefore', c.noteCanaryBeforeApproval, 'noteAfter', c.noteCanaryAfterApproval);
}
