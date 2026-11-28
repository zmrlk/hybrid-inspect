import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../../src/lib/contracts';
import { cellToBox, clampBox, suggestedMaskBox, toImageBox } from '../../../src/lib/redaction/geometry';

const natural = { width: 120, height: 90 };
const preview = { width: 60, height: 45 };

describe('preview selections', () => {
  const expected = { x: 10, y: 14, width: 30, height: 20 };

  it('maps a half-size preview to image pixels', () => {
    expect(toImageBox({ x: 5, y: 7, width: 15, height: 10 }, preview, natural)).toEqual(expected);
  });

  it('normalizes a drag up and left', () => {
    expect(toImageBox({ x: 20, y: 17, width: -15, height: -10 }, preview, natural)).toEqual(expected);
  });
});

describe('clipping', () => {
  it.each([
    ['left', -5, 20, 0, 20, 5, 10],
    ['right', 115, 20, 115, 20, 5, 10],
    ['top', 20, -5, 20, 0, 10, 5],
    ['bottom', 20, 85, 20, 85, 10, 5],
  ] as const)('clips at the %s edge', (_, x, y, left, top, width, height) => {
    expect(clampBox({ x, y, width: 10, height: 10 }, natural)).toEqual({ x: left, y: top, width, height });
  });

  it.each([[-20, 10], [120, 10], [10, -10], [10, 100]])('rejects an outside box at (%i, %i)', (x, y) => {
    expect(clampBox({ x, y, width: 10, height: 10 }, natural)).toBeNull();
  });

  it('fully covers partially selected pixels without turning a click into a mask', () => {
    expect(clampBox({ x: 0.5, y: 1.1, width: 2, height: 3 }, natural)).toEqual({ x: 0, y: 1, width: 3, height: 4 });
    expect(clampBox({ x: 0.5, y: 1.1, width: 0, height: 0 }, natural)).toBeNull();
  });
});

describe('suggested cells', () => {
  it.each(GRID_CELLS.map((cell, index) => ({ cell, index })))('places $cell in its ninth of the image', ({ cell, index }) => {
    expect(cellToBox(cell, natural)).toEqual({ x: (index % 3) * 40, y: Math.floor(index / 3) * 30, width: 40, height: 30 });
  });
});

describe('suggested masks', () => {
  const photo = { width: 1024, height: 768 };
  const contains = (outer: { x: number; y: number; width: number; height: number }, inner: typeof outer) =>
    outer.x <= inner.x && outer.y <= inner.y
    && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;

  it('covers a phone note that crosses the edge of its cell', () => {
    const note = { x: 209, y: 294, width: 195, height: 108 };
    expect(contains(cellToBox('left', photo), note)).toBe(false);
    expect(contains(suggestedMaskBox('left', photo), note)).toBe(true);
  });

  it.each(GRID_CELLS)('keeps the %s suggestion inside the image and around its cell', (cell) => {
    const box = suggestedMaskBox(cell, photo);
    expect(contains({ x: 0, y: 0, ...photo }, box)).toBe(true);
    expect(contains(box, cellToBox(cell, photo))).toBe(true);
  });
});

describe('suggested masks next to the nameplate', () => {
  const photo = { width: 1024, height: 768 };
  // Measured on public/demo/heat-pump/images/hp-01.png.
  const plate = { x: 594, y: 269, width: 174, height: 238 };
  const note = { x: 209, y: 294, width: 196, height: 109 };
  const contains = (outer: typeof plate, inner: typeof plate) =>
    outer.x <= inner.x && outer.y <= inner.y
    && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height;
  const overlaps = (a: typeof plate, b: typeof plate) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  it('stops the face mask at the top of the nameplate', () => {
    const face = suggestedMaskBox('top-right', photo, [plate]);
    expect(face).toEqual({ x: 512, y: 0, width: 512, height: 269 });
    expect(overlaps(face, plate)).toBe(false);
  });

  it('keeps the whole phone note covered when its reach does not touch the nameplate', () => {
    const phone = suggestedMaskBox('left', photo, [plate]);
    expect(phone).toEqual(suggestedMaskBox('left', photo));
    expect({ left: phone.x, right: phone.x + phone.width }).toEqual({ left: 0, right: 512 });
    expect(contains(phone, note)).toBe(true);
  });

  it('stops at a nameplate given only as its grid cell', () => {
    expect(suggestedMaskBox('top-right', photo, [cellToBox('right', photo)]).height).toBe(256);
  });

  it('still covers the flagged cell whole when the nameplate lies inside it', () => {
    const inside = { x: 700, y: 20, width: 100, height: 100 };
    const box = suggestedMaskBox('top-right', photo, [inside]);
    expect(contains(box, cellToBox('top-right', photo))).toBe(true);
  });
});
