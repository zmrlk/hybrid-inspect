import { expect, test } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

let server: ViteDevServer;
let editorUrl: string;

test.beforeAll(async () => {
  // The shared preview server serves production assets. This page belongs to the dev server only.
  server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false } });
  await server.listen();
  editorUrl = new URL('src/lib/redaction/dev.html', server.resolvedUrls!.local[0]).href;
});

test.afterAll(async () => { await server?.close(); });

for (const canvas of ['OffscreenCanvas', 'HTMLCanvasElement']) {
  test(`exports masked pixels and removes EXIF using ${canvas}`, async ({ page }) => {
    if (canvas === 'HTMLCanvasElement') {
      await page.addInitScript(() => Object.defineProperty(window, 'OffscreenCanvas', { value: undefined }));
    }
    await page.goto(editorUrl);
    const apply = page.getByRole('button', { name: 'Apply mask' });
    const surface = page.getByRole('group', { name: 'Image masking surface' });
    await expect(surface.locator('rect.hint')).toHaveCount(1);
    await expect(apply).toBeDisabled();
    const bounds = await surface.boundingBox();
    if (!bounds) throw new Error('Missing image masking surface.');
    const drag = async () => {
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width / 6, bounds.y + bounds.height / 6);
    };

    await drag();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(apply).toBeDisabled();
    await drag();
    await page.mouse.up();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(apply).toBeDisabled();
    await drag();
    await page.mouse.up();
    await page.getByRole('button', { name: 'Clear' }).click();
    await expect(apply).toBeDisabled();
    await drag();
    await page.mouse.up();
    await apply.click();

    const output = page.getByAltText('Masked export');
    await expect(output).toBeVisible();
    const result = await output.evaluate(async (element: HTMLImageElement) => {
      await element.decode();
      const blob = await (await fetch(element.src)).blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const canvas = document.createElement('canvas');
      canvas.width = element.naturalWidth;
      canvas.height = element.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(element, 0, 0);
      const rgb = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data.slice(0, 3));
      const exif = [69, 120, 105, 102, 0, 0];
      const hasExif = bytes.some((byte, i) => byte === 0xff && bytes[i + 1] === 0xe1 &&
        exif.every((value, offset) => bytes[i + 4 + offset] === value));
      return { type: blob.type, magic: Array.from(bytes.slice(0, 2)), hasExif, center: rgb(60, 40), corner: rgb(165, 105) };
    });
    expect(result.type).toBe('image/jpeg');
    expect(result.magic).toEqual([0xff, 0xd8]);
    expect(result.hasExif).toBe(false);
    for (const channel of result.center) expect(Math.abs(channel - 17)).toBeLessThanOrEqual(2);
    for (const channel of result.corner) expect(Math.abs(channel - 204)).toBeLessThanOrEqual(2);
  });
}
