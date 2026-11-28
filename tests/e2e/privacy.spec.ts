import { expect, test, type Page, type Request } from '@playwright/test';

// A canary hidden in the photo bytes (after the PNG end chunk, where image decoders ignore it)
// and in the note. Neither may appear in any request before the user consents to a cloud review.
const CANARY = 'CANARY-7f3a9c-RAW-PHOTO';
const PNG = Buffer.concat([
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'),
  Buffer.from(CANARY),
]);
const NOTE = `Seal leaking after warm-up. ${CANARY}`;

// The photo travels base64-encoded, so look for the canary at all three byte alignments.
const needles = [CANARY, ...[0, 1, 2].map((pad) => Buffer.from('x'.repeat(pad) + CANARY).toString('base64').slice(4, -4))];

function watch(page: Page): () => string[] {
  const leaks: string[] = [];
  page.on('request', (r: Request) => {
    if (/^(data|blob):/.test(r.url())) return;
    const body = r.postDataBuffer()?.toString('latin1') ?? '';
    const haystack = `${decodeURIComponent(r.url())}\n${body}`;
    if (needles.some((n) => haystack.includes(n))) leaks.push(`${r.method()} ${r.url()}`);
  });
  return () => leaks;
}

async function addPhoto(page: Page, query = '') {
  await page.goto(`/${query}`);
  await page.locator('input[type=file]').first().setInputFiles({ name: 'pump.png', mimeType: 'image/png', buffer: PNG });
  await page.getByLabel('Technician note').fill(NOTE);
}

test('on-device path: photo and note never leave the browser, through to the warranty check', async ({ page }) => {
  const leaks = watch(page);
  await addPhoto(page);
  await page.getByRole('button', { name: 'Review on this device' }).click();
  await page.getByRole('button', { name: 'Approve card' }).click();
  await page.getByRole('button', { name: 'Send and check warranty' }).click();
  await expect(page.getByRole('heading', { name: 'Covered by warranty' })).toBeVisible();
  expect(leaks()).toEqual([]);
});

test('no local model, manual card: nothing leaves the browser', async ({ page }) => {
  const leaks = watch(page);
  await addPhoto(page, '?model=unavailable');
  await page.getByRole('button', { name: 'Fill in the card manually' }).click();
  await page.getByLabel('Equipment').fill('Pump HX-450');
  await page.getByRole('button', { name: 'Approve card' }).click();
  await expect(page.getByText('Approved', { exact: true })).toBeVisible();
  expect(leaks()).toEqual([]);
});

test('no local model, cloud review: nothing leaves before consent, including after a cancel', async ({ page }) => {
  const leaks = watch(page);
  await addPhoto(page, '?model=unavailable');
  await page.getByRole('button', { name: 'Review in the cloud' }).click();
  await expect(page.getByText('photo and note leave this device')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(leaks()).toEqual([]);
  await page.getByRole('button', { name: 'Review in the cloud' }).click();
  expect(leaks()).toEqual([]);
  await page.getByRole('button', { name: 'Send photo to the cloud' }).click();
  await expect(page.getByText('Service card')).toBeVisible();
});

test('the leak detector catches the note and the base64 photo in a request body', async ({ page }) => {
  const leaks = watch(page);
  await page.goto('/');
  const photo64 = PNG.toString('base64');
  await page.evaluate(async ([note, photo]) => {
    await fetch('/leak-note', { method: 'POST', body: note }).catch(() => {});
    await fetch('/leak-photo', { method: 'POST', body: JSON.stringify({ inlineData: { data: photo } }) }).catch(() => {});
  }, [NOTE, photo64]);
  expect(leaks()).toEqual([expect.stringContaining('/leak-note'), expect.stringContaining('/leak-photo')]);
});
