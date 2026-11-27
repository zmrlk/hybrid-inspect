import type { MaskBox } from '../contracts';
import { clampBox } from './geometry';

/**
 * Replaces selected image pixels on a fresh canvas. Encoding that raster as JPEG creates
 * new bytes without copying source EXIF or GPS metadata. The input blob stays local and
 * untouched. Decode, canvas, and JPEG encoding failures reject the export.
 */
export async function applyMasks(image: Blob, boxes: MaskBox[]): Promise<Blob> {
  const bitmap = await createImageBitmap(image);
  try {
    const canvas = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(bitmap.width, bitmap.height)
      : Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null;
    if (!context) throw new Error('Could not create the masking canvas.');

    context.drawImage(bitmap, 0, 0);
    context.fillStyle = '#111111';
    for (const box of boxes) {
      const clipped = clampBox(box, bitmap);
      if (clipped) context.fillRect(clipped.x, clipped.y, clipped.width, clipped.height);
    }

    const jpeg = 'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
      : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (jpeg?.type !== 'image/jpeg') throw new Error('Could not encode a masked JPEG.');
    return jpeg;
  } finally {
    bitmap.close();
  }
}
