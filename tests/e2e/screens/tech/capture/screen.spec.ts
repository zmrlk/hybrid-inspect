import { readFileSync, statSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const fixture = readFileSync('public/demo/heat-pump/images/hp-03.png');
const photo = { name: 'synthetic-device.png', mimeType: 'image/png', buffer: fixture };
const openNote = (page: Page) => page.getByRole('region', { name: 'Voice note' }).getByRole('button').first().click();
const note = 'Synthetic AW-9 outdoor unit: the fan rattles briefly during startup. The sound returns after a second cycle.';

test('Capture starts a new offline case and the original case link reopens its saved photo and note', async ({ page, context }) => {
  await page.goto('/#/tech/capture');
  await openNote(page);
  const field = page.getByRole('textbox', { name: 'Field note' });
  await expect(field).toBeEnabled();
  const caseUrl = page.url();
  const originalId = new URL(caseUrl).searchParams.get('case');
  expect(originalId).toBeTruthy();
  const origin = new URL(caseUrl).origin;
  const unexpectedRequests: string[] = [];
  await context.route(/^https?:/, route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.origin === origin && !url.search && url.pathname.startsWith('/demo/')
      && statSync('public' + url.pathname, { throwIfNoEntry: false })?.isFile()) {
      return route.continue();
    }
    unexpectedRequests.push(request.method() + ' ' + request.url());
    return route.abort();
  });

  await page.getByLabel('Choose device photo').setInputFiles(photo);
  await expect(page.getByRole('link', { name: /^(Check photo|Fill card manually)$/ })).toBeVisible();
  await field.fill(note);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Technician' });
  await navigation.getByRole('link', { name: 'Today' }).click();
  await context.setOffline(true);
  await navigation.getByRole('link', { name: 'Capture', exact: true }).click();
  await expect(page.getByText('New draft')).toBeVisible();
  const freshId = new URL(page.url()).searchParams.get('case');
  expect(freshId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  expect(freshId).not.toBe(originalId);
  await openNote(page);
  await expect(field).toHaveValue('');
  const img = page.getByAltText('Captured device');
  await expect(img).toHaveCount(0);
  expect(unexpectedRequests).toEqual([]);
  await context.unrouteAll();
  await context.setOffline(false);

  await page.goto(caseUrl);
  await openNote(page);
  await expect(field).toHaveValue(note);
  const bytes = await img.evaluate(async el => Array.from(new Uint8Array(await (await fetch((el as HTMLImageElement).src)).arrayBuffer())));
  expect(Buffer.from(bytes).equals(fixture)).toBe(true);

  await context.setOffline(true);
  await field.fill(note + ' Checked offline.');
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await openNote(page);
  await expect(field).toHaveValue(note + ' Checked offline.');
  await expect(img).toBeVisible();
  await page.goto('/?case=another-synthetic-case#/tech/capture');
  await expect(page.getByText('New draft')).toBeVisible();
  await openNote(page);
  await expect(field).toHaveValue('');
  await expect(img).toHaveCount(0);
});

for (const width of [390, 1440]) {
  test(`camera denial and file replacement at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Denied', 'NotAllowedError'); };
    });
    await page.goto('/#/tech/capture');
    await page.getByRole('button', { name: 'Open camera' }).click();
    await expect(page.getByText(/Camera unavailable/)).toBeVisible();
    const input = page.getByLabel('Choose device photo');
    await input.setInputFiles(photo);
    await expect(page.getByAltText('Captured device')).toBeVisible();
    await openNote(page);
    await page.getByRole('textbox', { name: 'Field note' }).fill(note);
    await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
    await input.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('invalid image') });
    await expect(page.getByText(/This file could not be opened/)).toBeVisible();
    const review = page.getByRole('link', { name: /^(Check photo|Fill card manually)$/ });
    await expect(review).toBeInViewport({ ratio: 1 });
    const box = await review.boundingBox();
    const nav = await page.getByRole('navigation', { name: 'Technician' }).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(nav!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const screenshot = info.outputPath(`capture-${width}.png`);
    await page.screenshot({ path: screenshot });
    await info.attach(`capture-${width}`, { path: screenshot, contentType: 'image/png' });
    await input.setInputFiles(photo);
    await expect(page.getByText(/This file could not be opened/)).toHaveCount(0);
  });
}

test('two camera actions save the frame and release the stream', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (constraints?.audio !== false) throw new Error('Unexpected audio request');
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 100;
      const media = canvas.captureStream();
      canvas.getContext('2d')!.fillRect(0, 0, 160, 100);
      Object.assign(window, { captureTrack: media.getVideoTracks()[0] });
      return media;
    };
  });
  await page.goto('/#/tech/capture');
  await page.getByRole('button', { name: 'Open camera' }).click();
  await page.getByRole('button', { name: 'Take photo' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as Window & { captureTrack?: MediaStreamTrack }).captureTrack?.readyState)).toBe('ended');
  await page.reload();
  await expect(page.getByAltText('Captured device')).toBeVisible();
});

test('dictation requires on-device availability and leaves the note editable after microphone denial', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput' } as MediaDeviceInfo];
    class LocalRecognizer {
      processLocally = false;
      static available = async (options: { processLocally: boolean }) => options.processLocally ? 'available' : 'unavailable';
      start() { throw new DOMException('Microphone denied', 'NotAllowedError'); }
    }
    Object.assign(window, { SpeechRecognition: LocalRecognizer });
  });
  await page.goto('/#/tech/capture');
  await openNote(page);
  await expect(page.getByRole('button', { name: 'Dictate on device' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Check local dictation' }).click();
  await page.getByRole('button', { name: 'Dictate on device' }).click();
  await expect(page.getByText('Microphone unavailable. Type your field note.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Field note' }).fill(note);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
});

test('independent edits in two tabs keep both the photo and the note', async ({ page, context }) => {
  await page.goto('/?case=shared-device-draft#/tech/capture');
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByText('New draft')).toBeVisible();
  await page.getByLabel('Choose device photo').setInputFiles(photo);
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await openNote(second);
  await second.getByRole('textbox', { name: 'Field note' }).fill(note);
  await expect(second.getByText('Saved on this device', { exact: true })).toBeVisible();
  await second.reload();
  await openNote(second);
  await expect(second.getByRole('textbox', { name: 'Field note' })).toHaveValue(note);
  await expect(second.getByAltText('Captured device')).toBeVisible();
});

test('an interrupted draft write keeps the note available for retry', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    let failOnce = true;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'activeCaseDrafts' && failOnce) {
        failOnce = false;
        throw new DOMException('Storage full', 'QuotaExceededError');
      }
      return put.apply(this, args);
    };
  });
  await page.goto('/#/tech/capture');
  await openNote(page);
  const field = page.getByRole('textbox', { name: 'Field note' });
  await field.fill(note);
  await expect(page.getByText('Draft could not be saved on this device.')).toBeVisible();
  await expect(field).toHaveValue(note);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await openNote(page);
  await expect(field).toHaveValue(note);
});

test('a missing speech pack keeps dictation off and accepts typed notes', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput' } as MediaDeviceInfo];
    class UnavailableRecognizer {
      static available = async () => 'downloadable';
      constructor() { throw new Error('Recognition must remain off without a local speech pack'); }
    }
    Object.assign(window, { SpeechRecognition: UnavailableRecognizer });
  });
  await page.goto('/#/tech/capture');
  await openNote(page);
  await page.getByRole('button', { name: 'Check local dictation' }).click();
  await expect(page.getByText('Local dictation is unavailable. Type your field note.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dictate on device' })).toHaveCount(0);
  await expect(page.getByLabel('Field note')).toBeEditable();
});

test('confirmed local dictation appends to the typed note and survives reload', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audioinput' } as MediaDeviceInfo];
    class LocalRecognizer {
      processLocally = false;
      onresult!: (event: unknown) => void;
      onend!: () => void;
      static available = async (options: { processLocally: boolean }) => options.processLocally ? 'available' : 'unavailable';
      start() {
        if (!this.processLocally) throw new Error('Only local recognition is allowed');
      }
      stop() {
        this.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'Fan rattles.' } }] });
        this.onend();
      }
    }
    Object.assign(window, { SpeechRecognition: LocalRecognizer });
  });
  await page.goto('/#/tech/capture');
  await openNote(page);
  const field = page.getByLabel('Field note');
  await field.fill('AW-9.');
  await page.getByRole('button', { name: 'Check local dictation' }).click();
  await page.getByRole('button', { name: 'Dictate on device' }).click();
  await page.getByRole('button', { name: 'Finish dictation' }).click();
  await expect(field).toHaveValue('AW-9. Fan rattles.');
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await openNote(page);
  await expect(field).toHaveValue('AW-9. Fan rattles.');
});
