import { describe, expect, it } from 'vitest';
import { cellToBox } from '../../../../../src/lib/redaction/geometry';
import type { MaskBox } from '../../../../../src/lib/contracts';
import { coverRect } from '../../../../../src/screens/tech/check/cover';

const image = { width: 1024, height: 768 };

/** The overlay as the screen draws it: a layer at the cover rect, the mask placed by percent of the image (MaskOverlay). */
function boxInFrame(box: MaskBox, img: typeof image, frame: { width: number; height: number }): MaskBox {
  const layer = coverRect(img, frame);
  return {
    x: layer.x + box.x / img.width * layer.width, y: layer.y + box.y / img.height * layer.height,
    width: box.width / img.width * layer.width, height: box.height / img.height * layer.height,
  };
}
const frames = [{ width: 358, height: 212 }, { width: 640, height: 480 }, { width: 1000, height: 300 }, { width: 200, height: 400 }];

function contains(outer: { x: number; y: number; width: number; height: number }, inner: typeof outer) {
  const e = 1e-9;
  return outer.x <= inner.x + e && outer.y <= inner.y + e
    && outer.x + outer.width + e >= inner.x + inner.width && outer.y + outer.height + e >= inner.y + inner.height;
}

describe('cover crop for the checked photo', () => {
  it.each(frames)('fills a %o frame and keeps the image aspect', frame => {
    const drawn = coverRect(image, frame);
    expect(drawn.width / drawn.height).toBeCloseTo(image.width / image.height);
    expect(contains(drawn, { x: 0, y: 0, ...frame })).toBe(true);
  });

  it.each(frames)('draws a detected area inside its overlay at %o', frame => {
    // A phone number that lies inside the reported grid cell.
    const area = { x: 40, y: 300, width: 280, height: 100 };
    const cell = cellToBox('left', image);
    expect(contains(cell, area)).toBe(true);
    expect(contains(boxInFrame(cell, image, frame), boxInFrame(area, image, frame))).toBe(true);
  });

  it('maps the image corners onto the drawn image corners', () => {
    const frame = { width: 358, height: 212 };
    const whole = boxInFrame({ x: 0, y: 0, ...image }, image, frame);
    expect(whole).toEqual(coverRect(image, frame));
  });
});
