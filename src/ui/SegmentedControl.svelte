<script lang="ts" generics="Value extends string">
  let { label, options, value = $bindable(), onchange }: {
    label: string; options: { value: Value; label: string }[]; value: Value; onchange?: (value: Value) => void;
  } = $props();
  const name = $props.id();
</script>

<div role="group" aria-label={label}>
  {#each options as option (option.value)}
    <label class:active={value === option.value}>
      <input type="radio" {name} value={option.value} checked={value === option.value}
        onchange={() => { value = option.value; onchange?.(value); }} />
      {option.label}
    </label>
  {/each}
</div>

<style>
  div { display: flex; flex-wrap: wrap; gap: var(--rb-s-1); padding: var(--rb-s-1); border-radius: var(--rb-r-md); background: var(--rb-surface); }
  label { position: relative; flex: 1 0 auto; display: grid; place-items: center; min-height: var(--rb-hit-pointer); padding-inline: var(--rb-s-2); border-radius: var(--rb-r-pill); font: var(--rb-t-caption); color: var(--rb-ink-muted); cursor: pointer; }
  input { position: absolute; opacity: 0; height: 1px; width: 1px; }
  .active { color: var(--rb-on-action); background: var(--rb-action); }
  label:active { background: var(--rb-surface-strong); }
  label:has(input:focus-visible) { outline: 2px solid var(--rb-focus); }
</style>
