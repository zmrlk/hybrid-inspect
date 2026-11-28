import type { MaskBox } from '../../../lib/contracts';

type Size = { width: number; height: number };

/** Where an image drawn with `object-fit: cover` (centred) lands in its frame, in frame pixels; it may overflow the frame. */
export function coverRect(image: Size, frame: Size): MaskBox {
  const scale = Math.max(frame.width / image.width, frame.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (frame.width - width) / 2, y: (frame.height - height) / 2, width, height };
}
