// Records the app shots of docs/video-script.md as .webm files outside the repo.
// Local-model shots run in the Gemini Nano test profile (Chrome attached over CDP, frames from
// Page.startScreencast encoded with ffmpeg); the no-model shots run in Playwright's Chromium.
// A cursor overlay makes pointer moves and clicks visible; an "offline" badge shows the real
// network state set through Playwright. CLOUD=1 adds the shots that need the cloud step.
import { spawn, execSync, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const PROFILE = process.env.NANO_PROFILE ?? join(homedir(), '.local/share/icc/browser-profiles/hybrid-inspect');
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_PORT = Number(process.env.APP_PORT ?? 4181);
const CDP_PORT = 9333;
const CLOUD = process.env.CLOUD === '1';
const ONLY = process.env.SHOTS?.split(',');
const OUT = process.env.OUT_DIR ?? join(homedir(), 'Karol/Kod/Artefakty/hybrid-inspect/nagrania', new Date().toISOString().slice(0, 10));
const VIEWPORT = { width: 1440, height: 900 };
const APP = `http://localhost:${APP_PORT}/`;
const STEP_TIMEOUT_MS = 3 * 60_000;
// Badge on case-07 in image pixels (1024x768), as in docs/evidence/masked-recheck.md.
const BADGE = { x: 690, y: 80, width: 305, height: 205 };

const OVERLAY = () => {
  const install = () => {
    if (document.getElementById('__cursor')) return;
    const style = document.createElement('style');
    style.textContent = `#__cursor{position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
      background:rgba(20,20,20,.35);border:2px solid #fff;box-shadow:0 0 0 1px rgba(0,0,0,.4);pointer-events:none;transition:transform .12s}
      #__cursor.down{transform:scale(.7);background:rgba(20,20,20,.6)}
      #__net{position:fixed;z-index:2147483646;bottom:16px;left:16px;padding:6px 12px;border-radius:6px;background:#111;color:#fff;
      font:600 14px system-ui;pointer-events:none}`;
    document.head.append(style);
    const dot = Object.assign(document.createElement('div'), { id: '__cursor' });
    document.body.append(dot);
    addEventListener('mousemove', (e) => { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; }, true);
    addEventListener('mousedown', () => dot.classList.add('down'), true);
    addEventListener('mouseup', () => dot.classList.remove('down'), true);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', install);
  else install();
};

const log = (...a) => console.error(new Date().toISOString().slice(11, 19), ...a);
const pause = (page, ms = 1500) => page.waitForTimeout(ms);
const shots = [];

// DEV=1 serves with the Vite dev server: App Check accepts the debug token only in dev builds on
// localhost, so cloud shots from this machine need it.
function startPreview(port) {
  const args = process.env.DEV === '1' ? ['vite', '--port', String(port), '--strictPort'] : ['vite', 'preview', '--port', String(port), '--strictPort'];
  const server = spawn('npx', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const ready = new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => d.toString().includes(`:${port}`) && resolve());
    server.on('exit', (code) => reject(new Error(`vite preview on port ${port} exited with ${code}`)));
  });
  return { server, ready };
}

async function setOffline(page, offline) {
  await page.context().setOffline(offline);
  await page.evaluate((on) => {
    document.getElementById('__net')?.remove();
    if (on) document.body.append(Object.assign(document.createElement('div'), { id: '__net', textContent: 'Network: offline' }));
  }, offline);
}

/** Screencast of a CDP-attached page, encoded with per-frame durations so pauses keep real time. */
async function screencast(page, name, script) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp });
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: VIEWPORT.width, maxHeight: VIEWPORT.height, everyNthFrame: 1 });
  const started = Date.now();
  let error = null;
  try {
    await script();
  } catch (e) {
    error = String(e);
  }
  await pause(page, 500);
  await cdp.send('Page.stopScreencast');
  const seconds = (Date.now() - started) / 1000;
  const file = join(OUT, `${name}.webm`);
  const dir = mkdtempSync(join(tmpdir(), 'shot-'));
  const list = frames.map((f, i) => {
    writeFileSync(join(dir, `${i}.jpg`), Buffer.from(f.data, 'base64'));
    const next = frames[i + 1]?.t ?? f.t + 0.5;
    return `file '${join(dir, `${i}.jpg`)}'\nduration ${Math.max(0.01, next - f.t).toFixed(3)}`;
  });
  writeFileSync(join(dir, 'list.txt'), `${list.join('\n')}\nfile '${join(dir, `${frames.length - 1}.jpg`)}'\n`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'),
    '-vf', `scale=${VIEWPORT.width}:${VIEWPORT.height}:force_original_aspect_ratio=decrease,pad=${VIEWPORT.width}:${VIEWPORT.height}:(ow-iw)/2:(oh-ih)/2,fps=30`,
    '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', file]);
  rmSync(dir, { recursive: true, force: true });
  shots.push({ name, file, seconds: Math.round(seconds), frames: frames.length, error });
  log(name, error ?? 'ok', `${Math.round(seconds)} s`);
}

async function smoothDrag(page, from, to) {
  await page.mouse.move(from.x, from.y, { steps: 20 });
  await pause(page, 400);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 40 });
  await page.mouse.up();
}

async function clickLike(page, locator) {
  const box = await locator.boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 15 });
  await pause(page, 300);
  await locator.click();
}

async function localShots(page) {
  const approve = page.getByRole('button', { name: 'Approve card' });
  await page.goto(APP);
  await pause(page, 1000);
  await screencast(page, '01-case07-offline-review', async () => {
    await clickLike(page, page.getByRole('button', { name: 'Use demo photo case-07' }));
    await pause(page, 2000);
    await setOffline(page, true);
    await pause(page, 1500);
    await clickLike(page, page.getByRole('button', { name: 'Review on this device' }));
    await approve.waitFor({ timeout: STEP_TIMEOUT_MS });
    await pause(page, 2500);
    await page.getByText('Personal data in the photo').first().scrollIntoViewIfNeeded();
    await pause(page, 3000);
    await approve.scrollIntoViewIfNeeded();
    await pause(page, 3000);
  });
  await screencast(page, '02-case07-mask', async () => {
    await page.evaluate(() => scrollTo(0, 0));
    await clickLike(page, page.getByRole('button', { name: 'Mask personal data' }));
    const canvas = page.getByLabel('Photo to redact');
    await canvas.waitFor();
    await pause(page, 1500);
    const box = await canvas.boundingBox();
    const sx = box.width / 1024, sy = box.height / 768;
    await smoothDrag(page, { x: box.x + BADGE.x * sx, y: box.y + BADGE.y * sy },
      { x: box.x + (BADGE.x + BADGE.width) * sx, y: box.y + (BADGE.y + BADGE.height) * sy });
    await pause(page, 1500);
    await clickLike(page, page.getByRole('button', { name: 'Apply mask' }));
    await pause(page, 1500);
  });
  await screencast(page, '03-case07-recheck', async () => {
    await page.waitForFunction(() => document.querySelector('[aria-label="AI sources"]')?.textContent?.includes('Re-check after masking'), null, { timeout: STEP_TIMEOUT_MS });
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }));
    await pause(page, 2000);
    const clean = page.getByText('No personal data found').first();
    const box = await clean.boundingBox();
    if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 20 });
    await pause(page, 4000);
    await approve.scrollIntoViewIfNeeded();
    await pause(page, 2500);
  });
  await screencast(page, '04-case07-approve-edit', async () => {
    await clickLike(page, approve);
    await page.getByText('What will be sent').waitFor({ timeout: STEP_TIMEOUT_MS });
    await page.getByText('What will be sent').scrollIntoViewIfNeeded();
    await pause(page, 3500);
    const nextStep = page.getByLabel('Next step');
    await nextStep.scrollIntoViewIfNeeded();
    await clickLike(page, nextStep);
    await page.keyboard.type('Check coupling alignment', { delay: 60 });
    await page.getByText('Changed after approval. Approve again before sending.').first().waitFor({ timeout: 10_000 });
    await pause(page, 3000);
    await clickLike(page, approve);
    await pause(page, 3000);
  });
  await setOffline(page, false);
}

async function cloudCase(page, name, id, holdOn) {
  await page.goto(APP);
  await pause(page, 800);
  await screencast(page, name, async () => {
    await clickLike(page, page.getByRole('button', { name: `Use demo photo ${id}` }));
    await pause(page, 1500);
    await clickLike(page, page.getByRole('button', { name: 'Review on this device' }));
    const approve = page.getByRole('button', { name: 'Approve card' });
    await approve.waitFor({ timeout: STEP_TIMEOUT_MS });
    await pause(page, 2000);
    await clickLike(page, approve);
    const send = page.getByRole('button', { name: 'Send and check warranty' });
    await send.waitFor({ timeout: STEP_TIMEOUT_MS });
    await pause(page, 2000);
    await clickLike(page, send);
    await page.getByRole('button', { name: 'Save report as PDF' }).waitFor({ timeout: STEP_TIMEOUT_MS });
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'smooth' }));
    await pause(page, 3000);
    for (const text of holdOn) {
      await page.getByText(text).first().scrollIntoViewIfNeeded().catch(() => {});
      await pause(page, 3500);
    }
  });
}

async function cloudShots(page) {
  await cloudCase(page, '05-case03-cloud-verdict', 'case-03', ['Why this recommendation?', 'HX-SEAL-1200', 'Work done']);
  await cloudCase(page, '08-case10-not-covered', 'case-10', ['Why this recommendation?']);
}

async function noModelShots() {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: VIEWPORT, recordVideo: { dir: OUT, size: VIEWPORT } });
  await context.addInitScript(OVERLAY);
  const page = await context.newPage();
  const started = Date.now();
  let error = null;
  try {
    await page.goto(APP);
    await pause(page, 1500);
    await clickLike(page, page.getByRole('button', { name: 'Use demo photo case-01' }));
    await pause(page, 3000);
    await clickLike(page, page.getByRole('button', { name: 'Review in the cloud' }));
    await page.getByText('Review this photo in the cloud?').first().waitFor({ timeout: 10_000 });
    await pause(page, 4000);
    if (CLOUD) {
      await clickLike(page, page.getByRole('button', { name: 'Send photo to the cloud' }));
      await page.getByRole('button', { name: 'Approve card' }).waitFor({ timeout: STEP_TIMEOUT_MS });
      await pause(page, 4000);
    }
  } catch (e) {
    error = String(e);
  }
  const video = page.video();
  await context.close();
  await browser.close();
  const file = join(OUT, '06-no-model-consent.webm');
  execSync(`mv "${await video.path()}" "${file}"`);
  shots.push({ name: '06-no-model-consent', file, seconds: Math.round((Date.now() - started) / 1000), error });
}

async function howItWorks(page) {
  await page.goto(`${APP}#how-it-works`);
  await screencast(page, '07-how-it-works', async () => {
    await pause(page, 2500);
    for (let i = 0; i < 4; i++) {
      await page.mouse.wheel(0, 400);
      await pause(page, 2000);
    }
  });
}

mkdirSync(OUT, { recursive: true });
const want = (name) => !ONLY || ONLY.includes(name);
const { server, ready } = startPreview(APP_PORT);
const needsProfile = ['local', 'cloud', 'how'].some(want);
const chrome = needsProfile
  ? spawn(CHROME, [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${CDP_PORT}`, `--window-size=${VIEWPORT.width},${VIEWPORT.height + 87}`,
    '--no-first-run', '--no-default-browser-check', '--disable-notifications', 'about:blank'], { stdio: 'ignore' })
  : null;
const report = { at: new Date().toISOString(), commit: execSync('git rev-parse --short HEAD').toString().trim(), out: OUT, cloud: CLOUD };
try {
  await ready;
  if (chrome) {
    await new Promise((r) => setTimeout(r, 4000));
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
    report.chrome = browser.version();
    const context = browser.contexts()[0];
    await context.addInitScript(OVERLAY);
    const page = context.pages()[0] ?? (await context.newPage());
    await page.setViewportSize(VIEWPORT);
    // One review before recording, so the recorded one does not include loading the model.
    await page.goto(APP);
    await page.getByRole('button', { name: 'Use demo photo case-01' }).click();
    await page.getByRole('button', { name: 'Review on this device' }).click();
    await page.getByRole('button', { name: 'Approve card' }).waitFor({ timeout: STEP_TIMEOUT_MS });
    if (want('local')) await localShots(page);
    if (want('cloud') && CLOUD) await cloudShots(page);
    if (want('how')) await howItWorks(page);
    await browser.close();
    chrome.kill();
  }
  if (want('nomodel')) await noModelShots();
} finally {
  chrome?.kill();
  server.kill();
}
report.shots = shots;
writeFileSync(join(OUT, 'shots.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
