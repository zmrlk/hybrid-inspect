import type { PhotoCheck } from '../contracts';

export interface GrayImage { data: Float32Array; width: number; height: number }

/** Box-downsamples RGBA pixels to luminance (0..255) so both metrics run on a fixed, small image. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number, maxSide = 512): GrayImage {
  const step = Math.max(1, Math.ceil(Math.max(width, height) / maxSide));
  const w = Math.floor(width / step);
  const h = Math.floor(height / step);
  const data = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) {
          const i = ((y * step + dy) * width + (x * step + dx)) * 4;
          sum += 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
        }
      }
      data[y * w + x] = sum / (step * step);
    }
  }
  return { data, width: w, height: h };
}

/**
 * Laplacian variance per tile, then the 90th percentile across tiles. A percentile instead of the
 * whole-image variance keeps one small sharp overlay (a label or watermark) from hiding a blurred photo.
 */
export function sharpness({ data, width, height }: GrayImage, tiles = 8): number {
  const tw = Math.floor(width / tiles);
  const th = Math.floor(height / tiles);
  const variances: number[] = [];
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      let n = 0, sum = 0, sq = 0;
      for (let y = Math.max(1, ty * th); y < Math.min(height - 1, (ty + 1) * th); y++) {
        for (let x = Math.max(1, tx * tw); x < Math.min(width - 1, (tx + 1) * tw); x++) {
          const i = y * width + x;
          const lap = data[i - 1] + data[i + 1] + data[i - width] + data[i + width] - 4 * data[i];
          n++;
          sum += lap;
          sq += lap * lap;
        }
      }
      if (n) variances.push(sq / n - (sum / n) ** 2);
    }
  }
  variances.sort((a, b) => a - b);
  return variances[Math.floor(variances.length * 0.9)] ?? 0;
}

export interface GlareRegion { area: number; edgeContrast: number }

/**
 * Largest 4-connected region of near-white pixels: its share of the image and the mean brightness
 * step across its border. Glare fades out softly (low edge contrast); a white label or nameplate
 * has hard edges and dark text (high edge contrast), so area alone cannot tell them apart.
 */
export function brightRegion({ data, width }: GrayImage, threshold = 250): GlareRegion {
  const seen = new Uint8Array(data.length);
  const stack: number[] = [];
  let best: GlareRegion = { area: 0, edgeContrast: 0 };
  for (let start = 0; start < data.length; start++) {
    if (seen[start] || data[start] < threshold) continue;
    let size = 0, edges = 0, contrast = 0;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      size++;
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= data.length) continue;
        if (data[j] >= threshold) {
          if (!seen[j]) {
            seen[j] = 1;
            stack.push(j);
          }
        } else {
          edges++;
          contrast += data[i] - data[j];
        }
      }
    }
    if (size > best.area) best = { area: size, edgeContrast: edges ? contrast / edges : 0 };
  }
  return { area: best.area / data.length, edgeContrast: best.edgeContrast };
}

// Calibrated on public/demo/cases.json at 512 px: blurred photos score about 1, the least sharp
// in-focus photo (an empty stand) about 600, nameplates 3900 and more.
export const SHARPNESS_MIN = 50;
// Glare on case-05 covers 2.3 % of the frame with a soft border (edge contrast 7); a white paper
// label on case-09 covers 4.7 % with a hard border (63). Small specular dots stay below the area.
export const GLARE_MIN_AREA = 0.005;
export const GLARE_MAX_EDGE_CONTRAST = 25;

export interface PhotoMeasures { sharpness: number; glare: GlareRegion }

export function measureGray(gray: GrayImage): PhotoMeasures {
  return { sharpness: sharpness(gray), glare: brightRegion(gray) };
}

/** Runs in the browser on the already downscaled photo; pixels never leave the page. */
export async function measurePhoto(image: Blob): Promise<PhotoMeasures> {
  const bitmap = await createImageBitmap(image);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return measureGray(toGray(data, canvas.width, canvas.height));
}

export function measuredPhotoCheck({ sharpness, glare }: PhotoMeasures): PhotoCheck {
  if (sharpness < SHARPNESS_MIN) return 'BLURRY';
  if (glare.area >= GLARE_MIN_AREA && glare.edgeContrast < GLARE_MAX_EDGE_CONTRAST) return 'NAMEPLATE_UNREADABLE';
  return 'OK';
}

const SEVERITY: Record<PhotoCheck, number> = { OK: 0, NAMEPLATE_UNREADABLE: 1, BLURRY: 2, SUBJECT_NOT_VISIBLE: 3 };

export function worstPhotoCheck(...checks: PhotoCheck[]): PhotoCheck {
  return checks.reduce((a, b) => (SEVERITY[b] > SEVERITY[a] ? b : a), 'OK');
}
