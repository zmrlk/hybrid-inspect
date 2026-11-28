<!--
  @component
  Tabs inside a record (Documentation, Steps, Messages, Device). `active` is bindable; the
  panel for the active tab is rendered by the `panel` snippet. Arrow keys move between tabs
  (WAI-ARIA tabs pattern with automatic activation).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  type Props = { label: string; tabs: string[]; active?: string; panel: Snippet<[string]> };
  let { label, tabs, active = $bindable(tabs[0]), panel }: Props = $props();
  const id = $props.id();
  let list: HTMLDivElement;

  function onkeydown(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = tabs[(tabs.indexOf(active) + step + tabs.length) % tabs.length];
    active = next;
    list.querySelector<HTMLButtonElement>(`[data-tab="${CSS.escape(next)}"]`)?.focus();
  }
</script>

<div class="tabs" role="tablist" aria-label={label} bind:this={list} tabindex="-1" {onkeydown}>
  {#each tabs as tab (tab)}
    <button
      type="button"
      role="tab"
      id="{id}-{tab}"
      data-tab={tab}
      aria-selected={tab === active}
      aria-controls="{id}-panel"
      tabindex={tab === active ? 0 : -1}
      onclick={() => (active = tab)}
    >{tab}</button>
  {/each}
</div>
<div class="panel" role="tabpanel" id="{id}-panel" aria-labelledby="{id}-{active}">
  {@render panel(active)}
</div>

<style>
  .tabs { display: flex; gap: var(--rb-s-4); overflow-x: auto; box-shadow: inset 0 -1px 0 var(--rb-line-subtle); }
  button { flex: none; min-height: var(--rb-hit-pointer); padding: 0; border: 0; background: none; color: var(--rb-ink-muted); font: var(--rb-t-body-strong); cursor: pointer; box-shadow: inset 0 -2px 0 transparent; transition: color var(--rb-dur-fast) var(--rb-ease); }
  button[aria-selected='true'] { color: var(--rb-ink); box-shadow: inset 0 -2px 0 var(--rb-ink); }
  button:active { background: var(--rb-surface); }
  @media (max-width: 760px) { button { min-width: var(--rb-hit); } }
  button:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
  .panel { font: var(--rb-t-body); padding-top: var(--rb-s-4); }
  @media (prefers-reduced-motion: reduce) { button { transition: none; } }
</style>
