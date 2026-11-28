// Run from the repository root with the project's Chromium lock. No raw image is served or written.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';

const dir = 'src/data/memory/seed/images';
const checkOnly = process.argv.includes('--check');
const fixtures = [
  { id: 'C-2284', file: 'heat-pump/images/hp-01.png', boxes: [
    { x: 775, y: 92, width: 108, height: 115 }, { x: 199, y: 286, width: 215, height: 124 },
  ] },
  { id: 'C-2288', file: 'espresso/images/leak.png', boxes: [] },
  { id: 'C-2291', file: 'images/case-10.png', boxes: [] },
  { id: 'C-2290', file: 'images/case-03.png', glare: true, boxes: [] },
];

async function output(file, bytes) {
  if (!checkOnly) return writeFile(join(dir, file), bytes);
  if (!Buffer.from(bytes).equals(await readFile(join(dir, file)))) throw new Error('Export changed: ' + file);
}

const bundle = await build({
  configFile: false, logLevel: 'error',
  build: { write: false, lib: { entry: 'scripts/demo/prototype-images/pipeline.ts', formats: ['iife'], name: 'walkthrough' } },
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  // The intercepted origin gives Web Crypto a secure context. No network request leaves the browser.
  await page.route('https://export.invalid/**', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto('https://export.invalid/');
  await page.addScriptTag({ content: bundle[0].output.find(file => file.type === 'chunk').code });
  const manifest = {};
  for (const { id, file, boxes, glare = false } of fixtures) {
    const source = await readFile(join('public/demo', file));
    const result = await page.evaluate(async args => window.walkthrough.exportCase(args), {
      id, input: source.toString('base64'), boxes, glare,
    });
    const { jpeg, ...metadata } = result;
    await output(id + '.jpg', Buffer.from(jpeg, 'base64'));
    manifest[id] = metadata;
  }
  await output('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
} finally {
  await browser.close();
}
