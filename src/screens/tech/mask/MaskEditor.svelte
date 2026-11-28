<script lang="ts">
  import { GRID_CELLS, type GridCell, type MaskBox } from '../../../lib/contracts';
  import { cellToBox, clampBox, toImageBox } from '../../../lib/redaction/geometry';
  import { Button, MaskOverlay } from '../../../ui';

  let { image, boxes, hints, names = {}, disabled, onchange, onerror }: {
    image: Blob; boxes: MaskBox[]; hints: GridCell[]; names?: Partial<Record<GridCell, string>>; disabled: boolean;
    onchange: (boxes: MaskBox[]) => void; onerror: () => void;
  } = $props();

  let source = $state('');
  let size = $state({ width: 0, height: 0 });
  let drag = $state<{ id: number; x: number; y: number } | null>(null);
  let selection = $state.raw<MaskBox | null>(null);

  $effect(() => {
    const url = URL.createObjectURL(image);
    source = url;
    size = { width: 0, height: 0 };
    return () => URL.revokeObjectURL(url);
  });

  /** A box placed from a flagged grid area carries that finding's name; a drawn box is just a mask. */
  function name(box: MaskBox) {
    const cell = GRID_CELLS.find((c) => {
      const b = cellToBox(c, size);
      return b.x === box.x && b.y === box.y && b.width === box.width && b.height === box.height;
    });
    return (cell && names[cell]) || 'Mask';
  }

  function point(event: PointerEvent) {
    const bounds = (event.currentTarget as SVGSVGElement).getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top, bounds };
  }

  function start(event: PointerEvent) {
    if (disabled || drag || event.button !== 0) return;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    const { x, y } = point(event);
    drag = { id: event.pointerId, x, y };
  }

  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    const { x, y, bounds } = point(event);
    selection = clampBox(toImageBox({ x: drag.x, y: drag.y, width: x - drag.x, height: y - drag.y }, bounds, size), size);
  }

  function cancel() {
    drag = null;
    selection = null;
  }

  function finish(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    move(event);
    if (selection && !disabled) onchange([...boxes, selection]);
    cancel();
  }

  function addCells(cells: GridCell[]) {
    const next = [...boxes];
    for (const cell of cells) {
      const box = clampBox(cellToBox(cell, size), size);
      if (box && !next.some((b) => b.x === box.x && b.y === box.y && b.width === box.width && b.height === box.height)) next.push(box);
    }
    if (next.length !== boxes.length) onchange(next);
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') cancel(); }} />
<div class="stage">
  <div class="photo">
    <img src={source || undefined} alt="Original with selected masks" draggable="false"
      onload={(e) => { const img = e.currentTarget as HTMLImageElement; size = { width: img.naturalWidth, height: img.naturalHeight }; }} {onerror} />
    {#if size.width}
      <svg viewBox={'0 0 ' + size.width + ' ' + size.height} role="img" aria-label="Mask selection"
        onpointerdown={start} onpointermove={move} onpointerup={finish}
        onpointercancel={cancel} onlostpointercapture={cancel}>
        {#each hints as cell}<rect class="hint" {...cellToBox(cell, size)} />{/each}
        {#each boxes as box}<rect class="mask" {...box} />{/each}
        {#if selection}<rect class="mask" {...selection} />{/if}
      </svg>
      {#each boxes as box}<MaskOverlay label={name(box)} {box} imageWidth={size.width} imageHeight={size.height} />{/each}
    {/if}
  </div>
</div>
<div class="tools">
  {#if hints.length}
    <Button size="touch" disabled={disabled || !size.width} onclick={() => addCells(hints)}>Mask suggested areas</Button>
  {/if}
  <Button size="touch" disabled={disabled || !boxes.length} onclick={() => onchange(boxes.slice(0, -1))}>Undo last mask</Button>
</div>
<details>
  <summary>Choose grid area</summary>
  <div class="grid" role="group" aria-label="Add a mask by location">
    {#each GRID_CELLS as cell}<Button size="touch" disabled={disabled || !size.width} onclick={() => addCells([cell])}>{cell}</Button>{/each}
  </div>
</details>

<style>
  .stage { display: grid; place-items: center; background: var(--rb-surface); border-radius: var(--rb-r-md); overflow: hidden; }
  .photo { position: relative; max-width: 100%; line-height: 0; }
  img { display: block; max-width: 100%; max-height: 55vh; width: auto; height: auto; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; cursor: crosshair; touch-action: none; user-select: none; }
  .hint { fill: none; stroke: var(--rb-focus); stroke-width: 2; stroke-dasharray: 6 4; vector-effect: non-scaling-stroke; }
  /* Match the opaque pixels painted by applyMasks in both colour schemes. */
  .mask { fill: rgb(17 17 17); }
  .tools { display: flex; gap: var(--rb-s-2); flex-wrap: wrap; }
  summary { width: fit-content; align-content: center; min-height: var(--rb-hit); padding-inline: var(--rb-s-3); border-radius: var(--rb-r-sm); font: var(--rb-t-body-strong); cursor: pointer; transition: background-color var(--rb-dur-fast) var(--rb-ease); }
  summary:active { background: var(--rb-surface-strong); }
  summary:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { summary { transition: none; } }
  .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--rb-s-1); }
</style>
