import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../../../src/lib/contracts';
import { cellToBox, clampBox, toImageBox } from '../../../src/lib/redaction/geometry';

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
