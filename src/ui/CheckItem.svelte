<script lang="ts">
  import Icon from './Icon.svelte';
  let { label, checked, number, disabled = false, onchange }: {
    label: string; checked: boolean; number?: number; disabled?: boolean; onchange: (checked: boolean) => void;
  } = $props();
</script>

<label class:checked class:disabled>
  <input type="checkbox" {checked} {disabled} onchange={(event) => onchange(event.currentTarget.checked)} />
  <span class="box" aria-hidden="true">{#if checked}<Icon name="check" size={16} />{:else}{number ?? ''}{/if}</span>
  {label}
</label>

<style>
  label { position: relative; display: flex; align-items: center; gap: var(--rb-s-3); min-height: var(--rb-hit); padding: var(--rb-s-2) var(--rb-s-3); border-radius: var(--rb-r-md); background: var(--rb-surface); color: var(--rb-ink); font: var(--rb-t-body-strong); cursor: pointer; }
  input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .box { flex: none; width: var(--rb-r-xl); height: var(--rb-r-xl); display: grid; place-items: center; border: 2px solid currentColor; border-radius: var(--rb-r-sm); }
  .checked .box { background: var(--rb-ink); color: var(--rb-bg); border-color: var(--rb-ink); }
  label:has(input:focus-visible) { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  label:not(:has(input:disabled)):active { background: var(--rb-surface-strong); }
  .disabled, label:has(input:disabled) { cursor: default; color: var(--rb-ink-muted); }
</style>
