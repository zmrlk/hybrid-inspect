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
 * The reach stops at the edge of any area the technician must still read (the nameplate), but
 * the flagged cell itself is always covered whole, even where it overlaps such an area.
 */
export function suggestedMaskBox(cell: GridCell, naturalSize: Size, readAreas: readonly MaskBox[] = []): MaskBox {
  const box = cellToBox(cell, naturalSize);
  const reach = { x: box.width / 2, y: box.height / 2 };
  const top = box.y;
  const bottom = box.y + box.height;
  // Horizontal reach is tested against the cell's rows, vertical reach against the widened columns,
  // so the corners are checked too.
  const left = grow(box.x, Math.max(0, box.x - reach.x), [top, bottom], readAreas, 'x');
  const right = grow(box.x + box.width, Math.min(naturalSize.width, box.x + box.width + reach.x), [top, bottom], readAreas, 'x');
  const up = grow(top, Math.max(0, top - reach.y), [left, right], readAreas, 'y');
  const down = grow(bottom, Math.min(naturalSize.height, bottom + reach.y), [left, right], readAreas, 'y');
  return { x: left, y: up, width: right - left, height: down - up };
}

/** Moves an edge from `from` towards `to` and stops at the first read area the swept strip touches. */
function grow(from: number, to: number, span: [number, number], areas: readonly MaskBox[], axis: 'x' | 'y'): number {
  let edge = to;
  for (const area of areas) {
    const [start, size, crossStart, crossSize] = axis === 'x'
      ? [area.x, area.width, area.y, area.height]
      : [area.y, area.height, area.x, area.width];
    if (crossStart >= span[1] || crossStart + crossSize <= span[0]) continue;
    if (to < from && start + size > edge && start < from) edge = Math.min(from, Math.max(edge, start + size));
    if (to > from && start < edge && start + size > from) edge = Math.max(from, Math.min(edge, start));
  }
  return edge;
}
