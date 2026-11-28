import { GRID_CELLS, type GridCell, type MaskBox } from '../contracts';

type Size = { width: number; height: number };

/** Coordinates start at the preview's top-left content pixel. Scaling preserves fractional edges. */
export function toImageBox(screenBox: MaskBox, displayedSize: Size, naturalSize: Size): MaskBox {
  if (displayedSize.width <= 0 || displayedSize.height <= 0) {
    throw new RangeError('The preview must have a positive size.');
  }
  const scaleX = naturalSize.width / displayedSize.width;
  const scaleY = naturalSize.height / displayedSize.height;
  return {
    x: Math.min(screenBox.x, screenBox.x + screenBox.width) * scaleX,
    y: Math.min(screenBox.y, screenBox.y + screenBox.height) * scaleY,
    width: Math.abs(screenBox.width) * scaleX,
    height: Math.abs(screenBox.height) * scaleY,
  };
}

/** Clips a normalized selection to whole image pixels, covering every partially selected pixel. */
export function clampBox(box: MaskBox, naturalSize: Size): MaskBox | null {
  const left = Math.max(0, box.x);
  const top = Math.max(0, box.y);
  const right = Math.min(naturalSize.width, box.x + box.width);
  const bottom = Math.min(naturalSize.height, box.y + box.height);
  if (!(right > left && bottom > top)) return null;

  const x = Math.floor(left);
  const y = Math.floor(top);
  return { x, y, width: Math.ceil(right) - x, height: Math.ceil(bottom) - y };
}

/** Grid hints retain fractional boundaries and never imply permission to redact a region. */
export function cellToBox(cell: GridCell, naturalSize: Size): MaskBox {
  const index = GRID_CELLS.indexOf(cell);
  const width = naturalSize.width / 3;
  const height = naturalSize.height / 3;
  return { x: (index % 3) * width, y: Math.floor(index / 3) * height, width, height };
}

/**
 * A model hint names only a ninth of the image, while the data it flags can cross the cell edge.
 * The suggested mask therefore reaches half a cell into each neighbour, clipped to the image.
 */
export function suggestedMaskBox(cell: GridCell, naturalSize: Size): MaskBox {
  const box = cellToBox(cell, naturalSize);
  const left = Math.max(0, box.x - box.width / 2);
  const top = Math.max(0, box.y - box.height / 2);
  const right = Math.min(naturalSize.width, box.x + box.width * 1.5);
  const bottom = Math.min(naturalSize.height, box.y + box.height * 1.5);
  return { x: left, y: top, width: right - left, height: bottom - top };
}
