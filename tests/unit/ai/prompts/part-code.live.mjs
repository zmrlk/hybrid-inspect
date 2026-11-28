// Run against a local Vite dev server and the reserved Chrome profile with Gemini Nano.
import { chromium } from '@playwright/test';

const origin = new URL(process.env.VITE_ORIGIN ?? 'http://localhost:5315').origin;
if (!['localhost', '127.0.0.1'].includes(new URL(origin).hostname)) throw new Error('Expected a local Vite server');
const browser = await chromium.connectOverCDP(process.env.NANO_CDP ?? 'http://127.0.0.1:9315');
const page = await browser.contexts()[0].newPage();
const external = [];
try {
  await page.route('**/*', (route) => {
    const req = route.request();
    if (new URL(req.url()).origin === origin) return route.continue();
    external.push(req.postDataBuffer()?.byteLength ?? 0);
    return route.abort();
  });
  await page.route(origin + '/part-code-probe', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Part code probe</title>' }));
  await page.goto(origin + '/part-code-probe');

  for (const fixture of ['clear', 'glare', 'cropped']) {
    const start = external.length;
    const reading = await page.evaluate(async (fixture) => {
      const { readPartCode } = await import('/src/lib/ai/prompts/part-code.ts');
      const { localModelStatus } = await import('/src/lib/ai/onDevice.ts');
      const catalogue = await (await fetch('/demo/espresso/pack.json')).json();
      const numbers = catalogue.FieldAction.filter(action => action.packId === 'pack_brevaro_duo' && action.status === 'approved')
        .flatMap(action => action.parts.map(part => part.partNumber));
      const availability = await localModelStatus();
      if (availability !== 'available') throw new Error('Gemini Nano availability: ' + availability);
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 420;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#606568';
      ctx.fillRect(0, 0, 720, 420);
      ctx.fillStyle = '#171b20';
      ctx.fillRect(30, 30, 660, 180);
      ctx.font = '30px monospace';
      ctx.fillStyle = '#d5e0db';
      ctx.fillText('FAULT CODE', 55, 85);
      ctx.font = 'bold 74px monospace';
      ctx.fillText('F24', 55, 178);
      ctx.fillStyle = '#e7e4da';
      ctx.fillRect(30, 235, 660, 150);
      ctx.fillStyle = '#181818';
      ctx.font = '30px monospace';
      ctx.fillText('PART NUMBER', 55, 280);
      ctx.font = 'bold 54px monospace';
      ctx.fillText('BRV-GSK-58', fixture === 'cropped' ? 545 : 55, 355);
      if (fixture === 'glare') {
        const glow = ctx.createRadialGradient(320, 215, 85, 320, 215, 330);
        glow.addColorStop(0, 'white');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      const photo = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const run = await readPartCode(photo, numbers);
      return { availability, inputBytes: photo.size, ...run };
    }, fixture);
    const { errorCode, partNumber } = reading.data;
    const faultMatches = errorCode.suggestion === (fixture === 'glare' ? null : 'F24');
    const partMatches = partNumber.suggestion === (fixture === 'clear' ? 'BRV-GSK-58' : null);
    const externalRequests = external.length - start;
    const valid = faultMatches && partMatches && reading.origin === 'on_device' && externalRequests === 0;
    console.log(JSON.stringify({ fixture, ...reading, externalRequests,
      attemptedExternalBodyBytes: external.slice(start).reduce((sum, size) => sum + size, 0), valid }));
    if (!valid) process.exitCode = 1;
  }
} finally {
  await page.close();
  await browser.close();
}
