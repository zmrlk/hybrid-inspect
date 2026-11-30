<!-- @component Nine buttons laid out as the 3×3 areas of a photo. Each shows where its area sits instead of a word,
  so every button fits one row at phone width; the area name is the button's accessible name. -->
<script lang="ts">
  let { label, cells, disabled = false, onpick }: {
    label: string; cells: readonly { id: string; label: string }[]; disabled?: boolean; onpick: (id: string) => void;
  } = $props();
</script>

<div class="grid" role="group" aria-label={label}>
  {#each cells as cell, i (cell.id)}
    <button type="button" class="cell" {disabled} aria-label={cell.label} title={cell.label} onclick={() => onpick(cell.id)}>
      <span class="area" aria-hidden="true"><span class="spot" style:grid-row={Math.floor(i / 3) + 1} style:grid-column={(i % 3) + 1}></span></span>
    </button>
  {/each}
</div>

<style>
  .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--rb-s-2); }
  .cell { display: grid; place-items: center; min-height: var(--rb-hit); border: 0; border-radius: var(--rb-r-md); background: var(--rb-action-soft); color: var(--rb-ink); cursor: pointer; transition: background-color 120ms ease; }
  .cell:active { background: var(--rb-line); }
  .cell:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .cell:disabled { background: var(--rb-disabled); color: var(--rb-on-disabled); cursor: not-allowed; }
  .area { display: grid; grid-template: repeat(3, 1fr) / repeat(3, 1fr); width: var(--rb-s-5); height: var(--rb-s-5); padding: 2px; box-sizing: border-box; border: 1.5px solid currentColor; border-radius: var(--rb-s-1); }
  .spot { border-radius: 2px; background: currentColor; }
  @media (hover: hover) and (pointer: fine) { .cell:hover:not(:disabled) { background: var(--rb-surface-strong); } }
  @media (prefers-reduced-motion: reduce) { .cell { transition: none; } }
</style>
