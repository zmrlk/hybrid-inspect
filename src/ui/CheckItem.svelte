<script lang="ts">
  import Icon from './Icon.svelte';
  let { label, detail, checked, number, disabled = false, onchange }: {
    label: string; detail?: string; checked: boolean; number?: number; disabled?: boolean; onchange: (checked: boolean) => void;
  } = $props();
  const id = $props.id();
</script>

<label class:checked class:disabled>
  <span class="box" aria-hidden="true">{#if checked}<Icon name="check" size={16} />{:else}{number ?? ''}{/if}</span>
  <span class="copy">
    <span>
      <input type="checkbox" {checked} {disabled} aria-label={label} aria-describedby={detail ? `${id}-detail` : undefined} onchange={(event) => onchange(event.currentTarget.checked)} />
      {label}
    </span>
    {#if detail}<span class="detail" id="{id}-detail">{detail}</span>{/if}
  </span>
</label>

<style>
  label { position: relative; display: flex; align-items: center; gap: var(--rb-s-3); min-height: var(--rb-hit); padding: var(--rb-s-2) var(--rb-s-3); border-radius: var(--rb-r-md); background: var(--rb-surface); color: var(--rb-ink); font: var(--rb-t-body-strong); cursor: pointer; }
  /* The input spans the row, so the whole row is the check target. The detail sits above it: a click there reaches
     the detail's own content first and still toggles the box through the label. */
  input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: inherit; }
  .box { flex: none; width: var(--rb-r-xl); height: var(--rb-r-xl); display: grid; place-items: center; border: 2px solid currentColor; border-radius: var(--rb-r-sm); }
  .copy { display: grid; min-width: 0; overflow-wrap: anywhere; }
  .detail { position: relative; z-index: 1; color: var(--rb-ink-muted); font: var(--rb-t-caption); }
  .checked .box { background: var(--rb-ink); color: var(--rb-bg); border-color: var(--rb-ink); }
  label:has(input:focus-visible) { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  label:not(:has(input:disabled)):active { background: var(--rb-surface-strong); }
  .disabled, label:has(input:disabled) { cursor: default; color: var(--rb-ink-muted); }
</style>
