<script lang="ts" generics="Value extends string">
  let { label, items, value = $bindable(), onchange }: {
    label: string; items: { value: Value; label: string; count: number }[]; value: Value; onchange?: (value: Value) => void;
  } = $props();
</script>

<div role="group" aria-label={label}>
  {#each items as item (item.value)}
    <button type="button" aria-pressed={item.value === value} onclick={() => { value = item.value; onchange?.(value); }}>
      {item.label}<span>{item.count}</span>
    </button>
  {/each}
</div>

<style>
  div { display: flex; flex-wrap: wrap; align-items: center; gap: var(--rb-s-1); }
  button { display: flex; align-items: center; gap: var(--rb-s-2); min-height: var(--rb-hit-pointer); padding: 0 var(--rb-s-3); border: 0; border-radius: var(--rb-r-sm); background: transparent; color: var(--rb-ink-muted); font: var(--rb-t-body-strong); cursor: pointer; }
  button[aria-pressed=true] { background: var(--rb-surface); color: var(--rb-ink); }
  button:active { background: var(--rb-surface-strong); }
  button:focus-visible { outline: 2px solid var(--rb-focus); }
  span { color: var(--rb-ink-muted); font: var(--rb-t-caption); font-variant-numeric: tabular-nums; }
</style>
