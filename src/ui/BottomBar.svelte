<!--
  @component
  Phone tab bar: four sections around a large round Capture action in the middle. Capture is
  a button-like link with its own accessible name; `count` puts an unread number on a tab.
-->
<script lang="ts">
  import Icon from './Icon.svelte';

  import type { TabItem } from './types';

  let { label, items, capture }: { label: string; items: TabItem[]; capture: { href: string; label: string } } = $props();
  const half = $derived(Math.ceil(items.length / 2));
</script>

{#snippet tab(item: TabItem)}
  <a class="tab" href={item.href} aria-current={item.current ? 'page' : undefined}>
    <Icon name={item.icon} />
    <span>{item.label}</span>
    {#if item.count}<span class="dot" aria-label="{item.count} unread">{item.count}</span>{/if}
  </a>
{/snippet}

<nav class="bar" aria-label={label}>
  {#each items.slice(0, half) as item (item.label)}{@render tab(item)}{/each}
  <a class="capture" href={capture.href} aria-label={capture.label}><Icon name="camera" size={28} /></a>
  {#each items.slice(half) as item (item.label)}{@render tab(item)}{/each}
</nav>

<style>
  .bar { display: grid; grid-template-columns: repeat(5, 1fr); align-items: start; padding: var(--rb-s-2) var(--rb-s-2) var(--rb-s-5); background: var(--rb-surface); box-shadow: 0 -1px 0 var(--rb-line-subtle); }
  .tab { position: relative; display: grid; justify-items: center; gap: var(--rb-s-1); min-height: 56px; padding-top: var(--rb-s-1); color: var(--rb-ink-muted); text-decoration: none; font: var(--rb-t-caption); border-radius: var(--rb-r-md); }
  .tab[aria-current='page'] { color: var(--rb-ink); }
  .tab:active { background: var(--rb-surface-strong); }
  .dot { position: absolute; top: 0; right: var(--rb-s-4); min-width: 20px; height: 20px; padding: 0 var(--rb-s-1); border-radius: var(--rb-r-pill); background: var(--rb-ink); color: var(--rb-surface); font: 600 12px/20px var(--rb-font); text-align: center; }
  .capture { justify-self: center; display: grid; place-items: center; width: 64px; height: 64px; margin-top: calc(-1 * var(--rb-s-5)); border-radius: 50%; background: var(--rb-action); color: var(--rb-on-action); box-shadow: 0 0 0 4px var(--rb-surface), var(--rb-sh-float); }
  .capture:active { background: var(--rb-action); }
  a:focus-visible { outline: 2px solid var(--rb-focus); outline-offset: 2px; }
</style>
