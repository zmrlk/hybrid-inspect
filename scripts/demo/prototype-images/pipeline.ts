import { buildWalkthroughRecords } from '../../../src/data/memory/seed/records';
import { CASE_IMAGE_MAX_BYTES, CASE_IMAGE_MAX_SIDE } from '../../../src/domain';
import type { MaskBox } from '../../../src/lib/contracts';
import { buildApprovedPayload, maskCount, maskForCloud } from '../../../src/lib/privacy/payload';

// The HX-1200 retake represents a reflection across the engraved serial on the synthetic plate.
async function withPlateGlare(source: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(source);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const glare = ctx.createLinearGradient(0, 372, 0, 432);
    glare.addColorStop(0, 'transparent');
    glare.addColorStop(0.18, 'white');
    glare.addColorStop(0.82, 'white');
    glare.addColorStop(1, 'transparent');
    ctx.fillStyle = glare;
    ctx.fillRect(520, 372, 445, 60);
    return canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close();
  }
}

export async function exportCase({ id, input, boxes, glare }: {
  id: string; input: string; boxes: MaskBox[]; glare: boolean;
}) {
  const record = buildWalkthroughRecords().cases!.find(c => c.id === id)!;
  const png = new Blob([Uint8Array.from(atob(input), c => c.charCodeAt(0))], { type: 'image/png' });
  const source = glare ? await withPlateGlare(png) : png;
  const masked = await maskForCloud(source, boxes);
  const approved = await buildApprovedPayload(record.payload.card, masked, new Date(record.payload.approvedAt), 'technician_confirmed');
  const bitmap = await createImageBitmap(approved.image);
  try {
    const { width, height } = bitmap;
    if (Math.max(width, height) > CASE_IMAGE_MAX_SIDE || approved.image.size > CASE_IMAGE_MAX_BYTES) {
      throw new Error('Case image exceeds its storage budget: ' + id);
    }
    const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    for (const box of boxes) {
      // JPEG edges can bleed; check every RGB channel four pixels inside the covered area.
      const { data } = ctx.getImageData(box.x + 4, box.y + 4, box.width - 8, box.height - 8);
      if (data.some((v, i) => i % 4 !== 3 && Math.abs(v - 17) > 8)) throw new Error('Incomplete mask: ' + id);
    }
    const bytes = new Uint8Array(await approved.image.arrayBuffer());
    return { jpeg: btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')), width, height,
      sha256: approved.imageSha256, maskCount: maskCount(masked), sourceBytes: source.size };
  } finally {
    bitmap.close();
  }
}
