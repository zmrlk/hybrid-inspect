import { describe, expect, it } from 'vitest';
import type { MaskBox } from '../../../../../src/lib/contracts';
import { suggestedMaskBox } from '../../../../../src/lib/redaction/geometry';

const image = { width: 1024, height: 768 };

function contains(outer: MaskBox, inner: MaskBox) {
  return outer.x <= inner.x && outer.y <= inner.y
    && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;
}

/** MaskOverlay places a box by percent of the full source image; Photo crops both photo and overlays alike. */
function percent(box: MaskBox) {
  return { x: box.x / image.width, y: box.y / image.height, width: box.width / image.width, height: box.height / image.height };
}

describe('suggested mask on Check', () => {
  it('covers the whole phone note of hp-01, reported in cell "left"', () => {
    // Measured on public/demo/heat-pump/images/hp-01.png.
    const note = { x: 209, y: 294, width: 196, height: 109 };
    const mask = suggestedMaskBox('left', image);
    expect(contains(mask, note)).toBe(true);
    expect(contains(percent(mask), percent(note))).toBe(true);
  });
});
