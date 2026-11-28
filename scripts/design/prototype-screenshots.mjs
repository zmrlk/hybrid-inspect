// Regenerates every PNG in design/gemini/screenshots/ from design/gemini/index.html.
// Usage: node scripts/design/prototype-screenshots.mjs [--only <file-name-substring>]
// Opened over file:// so the prototype resolves ../../public/ (photos, Allo font) from the repo.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const pageUrl = pathToFileURL(join(root, 'design/gemini/index.html')).href;
const outDir = join(root, 'design/gemini/screenshots');

const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };

// Desk frames are cut 1 px inside their border, matching the published 1326 x 760 frames.
const INSET_DESK = 1;

// kind: 'element' captures one node, 'viewport' captures the window after scrolling a node to `top`.
const SHOTS = [
  ...[
    ['T01-today-390.png', 'today'],
    ['T02-capture-390.png', 'capture'],
    ['T03-check-390.png', 'check'],
    ['T04-approve-390.png', 'approve'],
    ['T05-decision-390.png', 'decision'],
    ['T06-stop-390.png', 'stop'],
    ['T07-close-390.png', 'close'],
    ['T08-messages-390.png', 'messages'],
    ['T09-customers-390.png', 'customers'],
    ['T10-profile-390.png', 'profile'],
  ].map(([file, key]) => ({ file, viewport: PHONE, selector: `#shot-phone-${key} .phone-frame` })),
  { file: 'D01-phone-today-dark-390.png', viewport: PHONE, theme: 'dark', selector: '#shot-phone-today .phone-frame' },
  { file: 'W01-phone-today-worst-390.png', viewport: PHONE, worst: true, selector: '#shot-phone-today .phone-frame' },
  { file: 'W02-phone-approve-mismatch-390.png', viewport: PHONE, worst: true, selector: '#shot-phone-approve .phone-frame' },

  ...[
    ['L01-read-1440.png', 'laptop-read'],
    ['L02-sanitize-1440.png', 'laptop-sanitize'],
    ['L03-diagnose-1440.png', 'laptop-diagnose'],
    ['L04-write-1440.png', 'laptop-write'],
    ['L05-verify-1440.png', 'laptop-verify'],
    ['N01-queue-1440.png', 'network-queue'],
    ['N02-case-1440.png', 'network-case'],
    ['N03-claim-1440.png', 'network-claim'],
    ['N04-device-1440.png', 'network-device'],
    ['N05-library-1440.png', 'network-library'],
  ].map(([file, key]) => ({ file, viewport: DESK, selector: `#shot-${key} .desk-wrap`, inset: INSET_DESK })),
  { file: 'D02-network-queue-dark-1440.png', viewport: DESK, theme: 'dark', selector: '#shot-network-queue .desk-wrap', inset: INSET_DESK },
  { file: 'W03-network-claim-missing-1440.png', viewport: DESK, worst: true, selector: '#shot-network-claim .desk-wrap', inset: INSET_DESK },
  { file: 'S01-jury-start-1440.png', viewport: DESK, selector: '#shot-jury-start .desk-wrap' },

  // Gallery figures with their captions, as they appear on the prototype page.
  ...['today', 'capture', 'check', 'approve', 'decision', 'stop', 'close', 'messages', 'customers', 'profile']
    .map((key) => ({ file: `shot-phone-${key}.png`, viewport: PHONE, selector: `#shot-phone-${key}` })),
  ...['read', 'sanitize', 'diagnose', 'write', 'verify']
    .map((key) => ({ file: `shot-laptop-${key}.png`, viewport: DESK, selector: `#shot-laptop-${key}` })),
  ...['queue', 'case', 'claim', 'device', 'library']
    .map((key) => ({ file: `shot-network-${key}.png`, viewport: DESK, selector: `#shot-network-${key}` })),
  { file: 'shot-jury-start.png', viewport: DESK, selector: '#shot-jury-start' },
  { file: 'dark-phone-today.png', viewport: PHONE, theme: 'dark', selector: '#shot-phone-today' },
  { file: 'dark-network-queue.png', viewport: DESK, theme: 'dark', selector: '#shot-network-queue' },
  { file: 'worst-phone-today.png', viewport: PHONE, worst: true, selector: '#shot-phone-today' },
  { file: 'worst-phone-approve.png', viewport: PHONE, worst: true, selector: '#shot-phone-approve' },

  // Interactive stage in a real window: the frame starts below the screen pills, as a visitor sees it.
  ...['V01-viewport-390-T6-stop.png', 'viewport-390-stop-top.png'].map((file) => ({
    file, viewport: PHONE, kind: 'viewport', setup: "setScenario('ip'); goPhone('stop')",
    selector: '#interactive-stage .phone-frame', top: 96,
  })),
  ...['V02-viewport-1440-L3-diagnose.png', 'viewport-1440-laptop-l3.png'].map((file) => ({
    file, viewport: DESK, kind: 'viewport', setup: "goLaptop('diagnose')",
    selector: '#interactive-stage .desk-wrap', top: 97,
  })),
];

const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const shot of SHOTS.filter((s) => !only || s.file.includes(only))) {
    const page = await browser.newPage({ viewport: shot.viewport, deviceScaleFactor: 1 });
    await page.goto(pageUrl, { waitUntil: 'load' });
    await page.evaluate(({ theme, worst, setup }) => {
      if (theme) setTheme(theme);
      if (worst) setWorstCase(true);
      if (setup) (0, eval)(setup);
    }, { theme: shot.theme, worst: shot.worst, setup: shot.setup });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    });
    const fontOk = await page.evaluate(() => document.fonts.check('500 16px Allo')
      && [...document.fonts].some((f) => f.family.replace(/"/g, '') === 'Allo' && f.status === 'loaded'));
    if (!fontOk) throw new Error(`${shot.file}: Allo font did not load, refusing to capture a fallback font`);

    const path = join(outDir, shot.file);
    const node = page.locator(shot.selector).first();
    if (shot.kind === 'viewport') {
      await node.evaluate((el, top) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - top), shot.top);
      await page.screenshot({ path });
    } else if (shot.inset) {
      const box = await node.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x + window.scrollX, y: r.y + window.scrollY, width: r.width, height: r.height };
      });
      const i = shot.inset;
      await page.screenshot({
        path, fullPage: true,
        clip: { x: box.x + i, y: box.y + i, width: box.width - 2 * i, height: box.height - 2 * i },
      });
    } else {
      await node.screenshot({ path });
    }
    console.log(`${shot.file}`);
    await page.close();
  }
} finally {
  await browser.close();
}
