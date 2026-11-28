<script lang="ts">
  import type { GridCell, MaskBox } from '../contracts';
  import { clampBox, suggestedMaskBox, toImageBox } from './geometry';
  import { applyMasks } from './mask';

  interface Props {
    image: Blob;
    suggestedCells?: GridCell[];
    onapply: (blob: Blob, boxes: MaskBox[]) => void;
    oncancel: () => void;
  }
  let { image, suggestedCells = [], onapply, oncancel }: Props = $props();
  let preview: HTMLCanvasElement;
  let size = $state<{ width: number; height: number } | null>(null);
  let boxes = $state<MaskBox[]>([]);
  let drag = $state<{ id: number; x: number; y: number } | null>(null);
  let pending = $state<MaskBox | null>(null);
  let busy = $state(false);
  let error = $state('');
  let revision = 0;

  $effect(() => {
    const source = image;
    const canvas = preview;
    let active = true;
    size = null;
    boxes = [];
    resetDrag();
    busy = false;
    error = '';
    canvas.width = 0;
    createImageBitmap(source).then((bitmap) => {
      try {
        if (!active) return;
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Preview unavailable');
        context.drawImage(bitmap, 0, 0);
        size = { width: bitmap.width, height: bitmap.height };
      } finally {
        bitmap.close();
      }
    }).catch(() => {
      if (active) error = 'Could not display this image.';
    });
    return () => {
      active = false;
      revision++;
    };
  });

  function resetDrag() {
    drag = null;
    pending = null;
  }

  function point(event: PointerEvent) {
    const bounds = preview.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    };
  }

  function start(event: PointerEvent) {
    if (!size || busy || drag || event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, ...point(event) };
  }

  function move(event: PointerEvent) {
    if (!size || drag?.id !== event.pointerId) return;
    const end = point(event);
    const box = { x: drag.x, y: drag.y, width: end.x - drag.x, height: end.y - drag.y };
    pending = clampBox(toImageBox(box, { width: 1, height: 1 }, size), size);
  }

  function finish(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;
    move(event);
    if (pending) boxes = [...boxes, pending];
    resetDrag();
  }

  function interrupted(event: PointerEvent) {
    if (drag?.id === event.pointerId) resetDrag();
  }

  async function apply() {
    if (busy || drag || !boxes.length) return;
    const version = revision;
    const selection = $state.snapshot(boxes);
    busy = true;
    error = '';
    try {
      const result = await applyMasks(image, selection);
      if (version === revision) onapply(result, selection);
    } catch {
      if (version === revision) error = 'Could not export the masked image. Please try again.';
    } finally {
      if (version === revision) busy = false;
    }
  }

  function cancel() {
    revision++;
    resetDrag();
    busy = false;
    oncancel();
  }
</script>

<svelte:window onkeydown={(event) => { if (event.key === 'Escape' && drag) resetDrag(); }} />

<p>Drag over personal data to mask it. Dashed areas are suggestions.</p>
<div class="surface" role="group" aria-label="Image masking surface"
  onpointerdown={start} onpointermove={move} onpointerup={finish}
  onpointercancel={interrupted} onlostpointercapture={interrupted}>
  <canvas bind:this={preview} aria-label="Photo to redact"></canvas>
  {#if size}
    <svg viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
      {#each suggestedCells as cell}
        {@const hint = suggestedMaskBox(cell, size)}
        <rect class="hint" {...hint} />
      {/each}
      {#each boxes as box}
        <rect class="mask" {...box} />
      {/each}
      {#if pending}
        <rect class="mask" {...pending} />
      {/if}
    </svg>
  {/if}
</div>
{#if error}<p role="alert">{error}</p>{/if}
<div class="actions">
  <button type="button" disabled={busy || !!drag || !size || !suggestedCells.length} onclick={() => boxes = [...boxes, ...suggestedCells.map((c) => suggestedMaskBox(c, size!))]}>Mask suggested areas</button>
  <button type="button" disabled={busy || !!drag || !boxes.length} onclick={() => boxes = boxes.slice(0, -1)}>Undo</button>
  <button type="button" disabled={busy || !!drag || !boxes.length} onclick={() => boxes = []}>Clear</button>
  <button type="button" disabled={busy || !!drag || !boxes.length} onclick={apply}>Apply mask</button>
  <button type="button" onclick={cancel}>Cancel</button>
</div>

<style>
  .surface { position: relative; width: fit-content; max-width: 100%; touch-action: none; user-select: none; cursor: crosshair; }
  canvas { display: block; max-width: 100%; height: auto; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  .hint { fill: none; stroke: var(--mask-hint, white); stroke-width: 2; stroke-dasharray: 6 4; vector-effect: non-scaling-stroke; filter: drop-shadow(0 0 1px black); }
  .mask { fill: #111111; }
  .actions { display: flex; flex-wrap: wrap; gap: var(--mask-gap, 0.5rem); margin-block-start: 0.75rem; }
  button { min-height: 44px; padding-inline: 1rem; font: inherit; color: var(--mask-text, ButtonText); background: var(--mask-button, ButtonFace); border: 1px solid var(--mask-border, GrayText); border-radius: var(--mask-radius, 0.25rem); }
  button:disabled { opacity: 0.55; }
  button:focus-visible { outline: 3px solid var(--mask-focus, Highlight); outline-offset: 2px; }
</style>
